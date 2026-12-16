import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  readlinkSync,
  symlinkSync,
  rmSync,
  existsSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync, execFileSync } from "node:child_process";

for (const failure of ["none", "migration", "health"]) {
  test(`Deployment preserves or restores PostgreSQL data when ${failure}`, () => {
    const home = mkdtempSync(join(tmpdir(), "projectos-deploy-"));
    const base = join(home, ".local/share/projectos/staging");
    const shared = join(base, "shared");
    const previous = join(base, "releases", "a".repeat(40));
    const revision = "b".repeat(40);
    const bin = join(home, "bin");
    try {
      for (const dir of [shared, previous, bin, join(shared, "backups")]) mkdirSync(dir, { recursive: true });
      writeFileSync(
        join(shared, ".env"),
        'PROJECTOS_MASTER_KEY=example\nDATABASE_URL="postgresql://projectos:example@127.0.0.1:5432/projectos"\n',
      );
      writeFileSync(join(shared, "port"), "3000\n");
      writeFileSync(join(shared, "database-state"), "original database");
      writeFileSync(join(shared, "backups", "original"), "original backup");
      symlinkSync(previous, join(base, "current"));
      const stub = (name, body) =>
        writeFileSync(join(bin, name), "#!/usr/bin/env bash\nset -e\n" + body, {
          mode: 0o700,
        });
      stub("systemctl", "exit 0\n");
      stub("sleep", "exit 0\n");
      stub("curl", '[[ "$FAILURE" != health ]] || exit 22\nprintf \'{"status":"ok","release":"%s"}\' "$EXPECTED_RELEASE"\n');
      stub(
        "pg_dump",
        `out=""
for arg in "$@"; do case "$arg" in --file=*) out="\${arg#--file=}";; esac; done
cp "$SHARED/database-state" "$out"
`,
      );
      stub("pg_restore", 'cp "${@: -1}" "$SHARED/database-state"\n');
      stub(
        "npm",
        `if [[ "$*" == 'run upgrade' ]]; then
        echo upgraded > "$SHARED/database-state"
        [[ "$FAILURE" != migration ]] || exit 1
      fi
`,
      );
      const source = join(home, "source");
      mkdirSync(source);
      writeFileSync(join(source, "placeholder"), "tested release");
      const archive = join(home, "release.tar.gz");
      execFileSync("tar", ["-czf", archive, "-C", source, "."]);
      const result = spawnSync("bash", [resolve("scripts/deploy/release.sh"), "staging", revision, archive], {
        env: {
          ...process.env,
          HOME: home,
          PATH: bin + ":" + process.env.PATH,
          SHARED: shared,
          FAILURE: failure,
          EXPECTED_RELEASE: revision,
        },
        encoding: "utf8",
        timeout: 60000,
      });
      assert.equal(result.status, failure === "none" ? 0 : 1, result.stderr);
      assert.equal(
        readFileSync(join(shared, "database-state"), "utf8").trim(),
        failure === "none" ? "upgraded" : "original database",
      );
      assert.equal(readlinkSync(join(base, "current")), failure === "none" ? join(base, "releases", revision) : previous);
      if (failure !== "none") {
        assert.equal(readFileSync(join(shared, "backups", "original"), "utf8"), "original backup");
        assert.equal(existsSync(join(base, "releases", revision)), false);
      }
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });
}
