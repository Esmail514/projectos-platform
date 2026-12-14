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
  test(`Deployment preserves or restores data when ${failure}`, () => {
    const home = mkdtempSync(join(tmpdir(), "projectos-deploy-"));
    const base = join(home, ".local/share/projectos/staging");
    const shared = join(base, "shared");
    const previous = join(base, "releases", "a".repeat(40));
    const revision = "b".repeat(40);
    const bin = join(home, "bin");
    try {
      for (const dir of [
        shared,
        previous,
        bin,
        join(shared, "project-data"),
        join(shared, "backups"),
      ])
        mkdirSync(dir, { recursive: true });
      writeFileSync(join(shared, ".env"), "PROJECTOS_MASTER_KEY=example\n");
      writeFileSync(join(shared, "port"), "3000\n");
      writeFileSync(join(shared, "project-data", "original"), "original data");
      writeFileSync(join(shared, "backups", "original"), "original backup");
      symlinkSync(previous, join(base, "current"));
      execFileSync("python3", [
        "-c",
        "import sqlite3,sys; c=sqlite3.connect(sys.argv[1]);c.execute('create table sample(value)');c.execute('insert into sample values(1)');c.commit()",
        join(shared, "catalog.db"),
      ]);
      const stub = (name, body) =>
        writeFileSync(join(bin, name), "#!/usr/bin/env bash\nset -e\n" + body, {
          mode: 0o700,
        });
      stub("systemctl", "exit 0\n");
      stub("sleep", "exit 0\n");
      stub(
        "curl",
        '[[ "$FAILURE" != health ]] || exit 22\nprintf \'{"status":"ok","release":"%s"}\' "$EXPECTED_RELEASE"\n',
      );
      stub(
        "npm",
        `if [[ "$*" == 'run upgrade' ]]; then
        python3 -c 'import sqlite3,os; c=sqlite3.connect(os.environ["SHARED"]+"/catalog.db");c.execute("update sample set value=2");c.commit()'
        echo changed > "$SHARED/project-data/original"
        echo changed > "$SHARED/backups/original"
        [[ "$FAILURE" != migration ]] || exit 1
      fi\n`,
      );
      const source = join(home, "source");
      mkdirSync(source);
      writeFileSync(join(source, "placeholder"), "tested release");
      const archive = join(home, "release.tar.gz");
      execFileSync("tar", ["-czf", archive, "-C", source, "."]);
      const result = spawnSync(
        "bash",
        [resolve("scripts/deploy/release.sh"), "staging", revision, archive],
        {
          env: {
            ...process.env,
            HOME: home,
            PATH: bin + ":" + process.env.PATH,
            SHARED: shared,
            FAILURE: failure,
            EXPECTED_RELEASE: revision,
          },
          encoding: "utf8",
          timeout: 20000,
        },
      );
      assert.equal(result.status, failure === "none" ? 0 : 1, result.stderr);
      const value = execFileSync(
        "python3",
        [
          "-c",
          "import sqlite3,sys; print(sqlite3.connect(sys.argv[1]).execute('select value from sample').fetchone()[0])",
          join(shared, "catalog.db"),
        ],
        { encoding: "utf8" },
      ).trim();
      assert.equal(value, failure === "none" ? "2" : "1");
      assert.equal(
        readlinkSync(join(base, "current")),
        failure === "none" ? join(base, "releases", revision) : previous,
      );
      if (failure !== "none") {
        assert.equal(
          readFileSync(join(shared, "project-data", "original"), "utf8"),
          "original data",
        );
        assert.equal(
          readFileSync(join(shared, "backups", "original"), "utf8"),
          "original backup",
        );
        assert.equal(existsSync(join(base, "releases", revision)), false);
      }
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });
}
