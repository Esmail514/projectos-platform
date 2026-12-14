import { getQuickJS, shouldInterruptAfterDeadline } from "quickjs-emscripten";
import { prisma } from "./db";
import { check, InputError } from "./service";

export async function runFunction(projectId: string, name: string, input: unknown) {
  const row = await prisma.resource.findUnique({
    where: { projectId_kind_name: { projectId, kind: "function", name } },
  });
  check(row, "Function not found", 404);
  const { body } = JSON.parse(row.value);
  const payload = JSON.stringify(input ?? null);
  check(payload.length < 64000, "Payload too large");
  const engine = await getQuickJS();
  const vm = engine.newContext();
  vm.runtime.setMemoryLimit(12 * 1024 * 1024);
  vm.runtime.setMaxStackSize(256 * 1024);
  vm.runtime.setInterruptHandler(shouldInterruptAfterDeadline(Date.now() + 250));
  try {
    const result = vm.evalCode(
      'JSON.stringify((function(input){"use strict";\n' + body + "\n})(JSON.parse(" + JSON.stringify(payload) + ")))",
    );
    if (result.error) {
      result.error.dispose();
      throw new InputError("Function error or time limit exceeded");
    }
    try {
      const raw = vm.getString(result.value);
      check(raw && raw.length <= 256000, "Expected a JSON return value");
      return JSON.parse(raw);
    } finally {
      result.value.dispose();
    }
  } finally {
    vm.dispose();
  }
}
