/* eslint-disable @typescript-eslint/strict-boolean-expressions */
/* eslint-disable @typescript-eslint/no-explicit-any */
import path from "path";
import { ForgeResolveError } from "../../utils/errors";
import { runCmdSafe, runningOnWindows } from "../../utils/operatingSystem";

let resolvedForgeCommand: string;

export async function resolveForgeCommand() {
  if (resolvedForgeCommand) {
    return resolvedForgeCommand;
  }

  const potentialForgeCommands = ["forge"];

  if (runningOnWindows()) {
    // path.join 替代字符串模板, 避免不同操作系统路径分隔符问题
    potentialForgeCommands.push(
      path.join(process.env.USERPROFILE ?? "", ".cargo", "bin", "forge")
    );
    potentialForgeCommands.push(
      path.join(process.env.USERPROFILE ?? "", ".foundry", "bin", "forge")
    );
  } else {
    // XDG_CONFIG_HOME 缺失时回退到 HOME, 最终都通过 path.join 拼接避免模板字符串路径错误
    const home = process.env.XDG_CONFIG_HOME ?? process.env.HOME ?? "";
    potentialForgeCommands.push(path.join(home, ".foundry", "bin", "forge"));
  }

  for (const potentialForgeCommand of potentialForgeCommands) {
    try {
      // 用 execFile 形式调用, 避免 shell 解析路径中的特殊字符
      await runCmdSafe(potentialForgeCommand, ["--version"]);
      resolvedForgeCommand = potentialForgeCommand;

      return potentialForgeCommand;
    } catch (error: any) {
      if (
        error.code === 127 || // unix
        error.code === "ENOENT" || // unix
        error.toString().includes("is not recognized") || // windows (code: 1)
        error.toString().includes("cannot find the path") // windows (code: 1)
      ) {
        // command not found, then try the next potential command
        continue;
      } else {
        // command found but execution failed
        throw new ForgeResolveError(error.message);
      }
    }
  }

  throw new ForgeResolveError(
    `Couldn't find forge binary. Performed lookup: ${JSON.stringify(
      potentialForgeCommands
    )}`
  );
}
