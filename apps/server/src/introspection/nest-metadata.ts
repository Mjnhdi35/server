import { RequestMethod, type InjectionToken } from '@nestjs/common';
import type { DiscoveryService, MetadataScanner } from '@nestjs/core';
import { describeValue, type Described } from './describe-value.js';

type InstanceWrapper = ReturnType<DiscoveryService['getControllers']>[number];
type MetadataMap = Readonly<Record<string, Described>>;

export type RouteParameter = {
  readonly index: number;
  readonly source: string;
  readonly name: string | null;
  readonly type: Described;
  readonly pipes: Described;
  readonly schema: Described;
};

export type RouteDescription = {
  readonly httpMethod: string;
  readonly path: string;
  readonly module: string | null;
  readonly controller: string;
  readonly handler: string;
  readonly returnType: Described;
  readonly parameters: readonly RouteParameter[];
  readonly handlerMetadata: MetadataMap;
  readonly controllerMetadata: MetadataMap;
  readonly reaches: readonly string[];
};

export type ProviderDescription = {
  readonly name: string;
  readonly module: string | null;
  readonly implementation: string | null;
  readonly dependencies: readonly string[];
  readonly metadata: MetadataMap;
};

// Nest stores a parameter decorator under the key "<paramtype>:<index>" and does not export the
// names of the paramtype numbers.
const PARAMETER_SOURCES = [
  'REQUEST',
  'RESPONSE',
  'NEXT',
  'BODY',
  'QUERY',
  'PARAM',
  'HEADERS',
  'SESSION',
  'FILE',
  'FILES',
  'HOST',
  'IP',
  'RAW_BODY',
  'ACK',
  'COOKIES',
  'SIGNED_COOKIES',
];

export function collectRoutes(
  discovery: DiscoveryService,
  scanner: MetadataScanner,
): RouteDescription[] {
  return discovery
    .getControllers()
    .flatMap((wrapper) => routesOf(wrapper, scanner));
}

export function collectProviders(
  discovery: DiscoveryService,
): ProviderDescription[] {
  return discovery.getProviders().map((wrapper) => ({
    name: tokenName(wrapper.token),
    module: moduleName(wrapper),
    implementation: implementationName(wrapper),
    dependencies: dependenciesOf(wrapper).map((dependency) =>
      tokenName(dependency.token),
    ),
    // Value providers have no metatype at runtime, although Nest types it as nullable only.
    metadata:
      typeof wrapper.metatype === 'function'
        ? metadataOf(wrapper.metatype)
        : {},
  }));
}

function routesOf(
  wrapper: InstanceWrapper,
  scanner: MetadataScanner,
): RouteDescription[] {
  const controller = wrapper.metatype;
  if (controller === null) {
    return [];
  }
  const prototype: unknown = controller.prototype;
  if (typeof prototype !== 'object' || prototype === null) {
    return [];
  }
  const reaches = reachableFrom(wrapper);
  return scanner.getAllMethodNames(prototype).flatMap((handlerName) => {
    const handler: unknown = Reflect.get(prototype, handlerName);
    if (
      typeof handler !== 'function' ||
      !Reflect.hasMetadata('path', handler)
    ) {
      return [];
    }
    return pathsOf(controller).flatMap((prefix) =>
      pathsOf(handler).map((path) => ({
        httpMethod: httpMethodOf(handler),
        path: joinPath(prefix, path),
        module: moduleName(wrapper),
        controller: controller.name,
        handler: handlerName,
        returnType: describeValue(
          Reflect.getMetadata('design:returntype', prototype, handlerName),
        ),
        parameters: parametersOf(controller, prototype, handlerName),
        handlerMetadata: metadataOf(handler),
        controllerMetadata: metadataOf(controller),
        reaches,
      })),
    );
  });
}

function parametersOf(
  controller: Function,
  prototype: object,
  handlerName: string,
): RouteParameter[] {
  const types: unknown = Reflect.getMetadata(
    'design:paramtypes',
    prototype,
    handlerName,
  );
  const parameters: unknown = Reflect.getMetadata(
    '__routeArguments__',
    controller,
    handlerName,
  );
  if (typeof parameters !== 'object' || parameters === null) {
    return [];
  }
  return Object.entries(parameters)
    .map(([key, detail]: [string, unknown]) => {
      const [paramtype = '', position = ''] = key.split(':');
      const index = Number(position);
      const name = propertyOf(detail, 'data');
      return {
        index,
        source: PARAMETER_SOURCES[Number(paramtype)] ?? 'CUSTOM',
        name: typeof name === 'string' ? name : null,
        type: describeValue(Array.isArray(types) ? types[index] : undefined),
        pipes: describeValue(propertyOf(detail, 'pipes')),
        schema: describeValue(propertyOf(detail, 'schema')),
      };
    })
    .toSorted((left, right) => left.index - right.index);
}

function metadataOf(target: object): MetadataMap {
  const keys: unknown[] = Reflect.getMetadataKeys(target);
  return Object.fromEntries(
    keys.map((key) => [
      String(key),
      describeValue(Reflect.getMetadata(key, target)),
    ]),
  );
}

function reachableFrom(start: InstanceWrapper): string[] {
  const seen = new Set<InstanceWrapper>();
  const queue = [...dependenciesOf(start)];
  for (const wrapper of queue) {
    if (!seen.has(wrapper)) {
      seen.add(wrapper);
      queue.push(...dependenciesOf(wrapper));
    }
  }
  return [...seen].map((wrapper) => tokenName(wrapper.token));
}

function dependenciesOf(wrapper: InstanceWrapper): InstanceWrapper[] {
  const constructorDependencies = wrapper.getCtorMetadata() ?? [];
  const propertyDependencies = (wrapper.getPropertiesMetadata() ?? []).map(
    (property) => property.wrapper,
  );
  return [...constructorDependencies, ...propertyDependencies].filter(
    (dependency) => dependency !== undefined,
  );
}

function implementationName(wrapper: InstanceWrapper): string | null {
  const instance: unknown = wrapper.instance;
  return typeof instance === 'object' && instance !== null
    ? (instance.constructor?.name ?? null)
    : null;
}

function moduleName(wrapper: InstanceWrapper): string | null {
  return wrapper.host?.metatype.name ?? null;
}

export function tokenName(token: InjectionToken): string {
  return typeof token === 'function'
    ? token.name
    : String(token).replace(/ \(UUID: .*\)$/, '');
}

function httpMethodOf(handler: Function): string {
  const method: unknown = Reflect.getMetadata('method', handler);
  return typeof method === 'number'
    ? (RequestMethod[method] ?? String(method))
    : 'GET';
}

function pathsOf(target: Function): string[] {
  const path: unknown = Reflect.getMetadata('path', target);
  return (Array.isArray(path) ? path : [path]).map((part: unknown) =>
    typeof part === 'string' ? part : '',
  );
}

function joinPath(prefix: string, path: string): string {
  const parts = [prefix, path].flatMap((part) => part.split('/'));
  return `/${parts.filter((part) => part !== '').join('/')}`;
}

function propertyOf(value: unknown, key: string): unknown {
  return typeof value === 'object' && value !== null
    ? Reflect.get(value, key)
    : undefined;
}
