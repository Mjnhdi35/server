// Runs the checks that the current change needs. CI still checks the whole repository.
//   pnpm run check:changed --files   format and lint the changed files
//   pnpm run check:changed           also lint, typecheck and unit-test the affected apps
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");

const AFFECTS_EVERYTHING = [
  /^pnpm-(lock|workspace)\.yaml$/,
  /^package\.json$/,
  /^\.nvmrc$/,
  /^\.prettier(rc|ignore)[^/]*$/,
  /^(tsconfig|eslint\.config)[^/]*$/,
  /^tooling\/(tsconfig|eslint-config|prettier-config)\//,
];

const SHARED_DIRS = ["libs", "tooling"];

const LINTABLE = {
  server: /^apps\/server\/(src|test)\/.*\.ts$/,
  web: /^apps\/web\/.*\.(ts|tsx|js|mjs)$/,
};

/** Which apps the changed files touch, directly or through a shared package they depend on. */
export function affectedApps(files, apps) {
  if (files.some((file) => AFFECTS_EVERYTHING.some((p) => p.test(file)))) {
    return apps.map((app) => app.name);
  }
  return apps
    .filter((app) =>
      files.some(
        (file) =>
          (file.startsWith(`${app.dir}/`) && !isDocument(file, app.dir)) ||
          app.shared.some((dir) => file.startsWith(`${dir}/`)),
      ),
    )
    .map((app) => app.name);
}

function isDocument(file, appDir) {
  return file.endsWith(".md") || file.startsWith(`${appDir}/.claude/`);
}

function readJson(file) {
  return JSON.parse(readFileSync(path.join(root, file), "utf8"));
}

function workspaceApps() {
  const sharedDirs = SHARED_DIRS.flatMap((base) =>
    readdirSync(path.join(root, base)).map((d) => `${base}/${d}`),
  );
  const sharedByName = new Map(
    sharedDirs.map((dir) => [readJson(`${dir}/package.json`).name, dir]),
  );
  return readdirSync(path.join(root, "apps")).map((folder) => {
    const manifest = readJson(`apps/${folder}/package.json`);
    const names = Object.keys({
      ...manifest.dependencies,
      ...manifest.devDependencies,
    });
    return {
      name: manifest.name,
      dir: `apps/${folder}`,
      scripts: manifest.scripts ?? {},
      shared: names.flatMap((name) => sharedByName.get(name) ?? []),
    };
  });
}

function git(...args) {
  const result = spawnSync("git", args, { cwd: root, encoding: "utf8" });
  if (result.status !== 0) throw new Error(result.stderr.trim());
  return result.stdout.split("\n").filter(Boolean);
}

function changedFiles(base) {
  const [mergeBase] = git("merge-base", base, "HEAD");
  return [
    ...new Set([
      ...git("diff", "--name-only", "--no-renames", mergeBase),
      ...git("ls-files", "--others", "--exclude-standard"),
    ]),
  ];
}

function run(label, args) {
  const started = performance.now();
  const result = spawnSync("pnpm", args, {
    cwd: root,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  const seconds = ((performance.now() - started) / 1000).toFixed(1);
  const passed = result.status === 0;
  console.log(`${passed ? "PASS" : "FAIL"} ${label} (${seconds}s)`);
  if (!passed) {
    const output = `${result.stdout}${result.stderr}`.trimEnd().split("\n");
    console.log(output.slice(-60).join("\n"));
    console.log(`  rerun: pnpm ${args.join(" ")}`);
  }
  return passed;
}

function main() {
  const filesOnly = process.argv.includes("--files");
  const files = changedFiles(process.env.CHECK_BASE ?? "origin/main");
  const present = files.filter((file) => existsSync(path.join(root, file)));
  const apps = workspaceApps();
  const affected = apps.filter((app) =>
    affectedApps(files, apps).includes(app.name),
  );
  console.log(
    `${files.length} changed file(s); apps: ${affected.map((a) => a.name).join(", ") || "none"}`,
  );
  const results = [];

  if (present.length > 0) {
    results.push(
      run("format", [
        "exec",
        "prettier",
        "--check",
        "--ignore-unknown",
        ...present,
      ]),
    );
  }

  if (affected.length > 0) {
    results.push(
      run("shared packages build", [
        "--filter",
        "./libs/*",
        "--filter",
        "./tooling/*",
        "run",
        "build",
      ]),
    );
  }

  for (const app of affected) {
    const filter = ["--filter", app.name];
    if (filesOnly) {
      const lintable = present
        .filter((file) => LINTABLE[app.name]?.test(file))
        .map((file) => path.relative(app.dir, file));
      if (lintable.length > 0) {
        results.push(
          run(`${app.name} lint`, [...filter, "exec", "eslint", ...lintable]),
        );
      }
      continue;
    }
    results.push(run(`${app.name} lint`, [...filter, "run", "lint"]));
    // next build writes the route types that tsc reads.
    if (app.name === "web") {
      results.push(run("web build", [...filter, "run", "build"]));
    }
    results.push(
      run(`${app.name} typecheck`, [
        ...filter,
        "run",
        "typecheck",
        "--incremental",
      ]),
    );
    if (app.scripts.test) {
      results.push(run(`${app.name} test`, [...filter, "run", "test"]));
    }
  }

  process.exitCode = results.every(Boolean) ? 0 : 1;
}

if (import.meta.main) main();
