import {
  Controller,
  createParamDecorator,
  Get,
  HttpCode,
  Injectable,
  Param,
  Post,
  SetMetadata,
} from '@nestjs/common';
import {
  DiscoveryModule,
  DiscoveryService,
  MetadataScanner,
} from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { collectProviders, collectRoutes, tokenName } from './nest-metadata.js';

const Caller = createParamDecorator(() => 'caller');

@Injectable()
class ShelfStore {}

@Injectable()
class ShelfService {
  constructor(readonly store: ShelfStore) {}
}

@Controller('shelves')
class ShelfController {
  constructor(readonly shelves: ShelfService) {}

  @SetMetadata('audience', 'staff')
  @Get(':id')
  findOne(@Param('id') id: string): string {
    return id;
  }

  @Post()
  @HttpCode(202)
  create(@Caller() _caller: string): void {}

  notARoute(): void {}
}

describe('tokenName', () => {
  it('drops the random id Nest adds to APP_* tokens, so two runs give the same output', () => {
    expect(tokenName('APP_GUARD (UUID: 1f0c)')).toBe('APP_GUARD');
  });
});

describe('nest metadata collectors', () => {
  async function discover() {
    const moduleRef = await Test.createTestingModule({
      imports: [DiscoveryModule],
      controllers: [ShelfController],
      providers: [ShelfService, ShelfStore],
    }).compile();
    const discovery = moduleRef.get(DiscoveryService);
    return {
      discovery,
      routes: collectRoutes(discovery, new MetadataScanner()),
    };
  }

  it('lists only the handlers that are routes, with method and full path', async () => {
    const { routes } = await discover();

    expect(
      routes.map(
        (route) =>
          `${route.httpMethod} ${route.path} ${route.controller}.${route.handler}`,
      ),
    ).toEqual([
      'GET /shelves/:id ShelfController.findOne',
      'POST /shelves ShelfController.create',
    ]);
  });

  it('reports the parameters of a handler with their source and name', async () => {
    const { routes } = await discover();

    expect(routes[0]?.parameters).toEqual([
      expect.objectContaining({
        index: 0,
        source: 'PARAM',
        name: 'id',
        type: { class: 'String' },
      }),
    ]);
  });

  it('reports a custom parameter decorator without its random key', async () => {
    const { routes } = await discover();

    expect(routes[1]?.parameters).toEqual([
      expect.objectContaining({ index: 0, source: 'CUSTOM' }),
    ]);
  });

  it('keeps every metadata key of the handler, including custom ones', async () => {
    const { routes } = await discover();

    expect(routes[0]?.handlerMetadata).toMatchObject({ audience: 'staff' });
    expect(routes[1]?.handlerMetadata).toMatchObject({ __httpCode__: 202 });
  });

  it('follows the resolved dependencies of a controller through its providers', async () => {
    const { discovery, routes } = await discover();

    expect(routes[0]?.reaches).toEqual(['ShelfService', 'ShelfStore']);
    expect(collectProviders(discovery)).toContainEqual(
      expect.objectContaining({
        name: 'ShelfService',
        dependencies: ['ShelfStore'],
      }),
    );
  });
});
