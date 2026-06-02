import { exec, execFile, ExecOptions } from "child_process";
import os from "os";
import { uppercaseDriveLetter } from "./paths";

export function runningOnWindows() {
  return os.platform() === "win32";
}

// runCmd 保留为旧实现, 新代码请使用 runCmdSafe
// 已知调用方 (TruffleProject.runCmd("npm root --quiet -g")) 为硬编码, 无注入风险, 故继续保留
// @deprecated 请使用 runCmdSafe 避免 shell 注入风险
export async function runCmd(cmd: string, cwd?: string): Promise<string> {
  return new Promise((resolve, reject) => {
    exec(cmd, { cwd }, function (error, stdout) {
      if (error !== null) {
        reject(error);
        return;
      }

      resolve(stdout);
    });
  });
}

// runCmdSafe: 不走 shell, 直接以 argv 形式调用, 避免路径/参数中的特殊字符被 shell 解释
// file - 可执行文件路径或 PATH 中的命令名
// args - 命令参数数组
// cwd - 可选工作目录
export async function runCmdSafe(
  file: string,
  args: string[],
  cwd?: string
): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(file, args, { cwd }, function (error, stdout) {
      if (error !== null) {
        reject(error);
        return;
      }

      resolve(stdout);
    });
  });
}

/**
 * Executes a command using exec, writes provided input to stdin,
 * and returns a Promise that resolves with stdout and stderr.
 *
 * @deprecated 请使用 execWithInputSafe
 * @param {string} command - The command to execute.
 * @param {string} input - The input string to write to the child process's stdin.
 * @param {ExecOptions} options - The options to pass to the exec function.
 * @returns {Promise<{stdout: string, stderr: string}>}
 */
export async function execWithInput(
  command: string,
  input: string,
  options: ExecOptions = {}
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = exec(command, options, (error, stdout, stderr) => {
      // `error` is any execution error. e.g. command not found, non-zero exit code, etc.
      if (error) {
        reject(error);
      } else {
        resolve({ stdout, stderr });
      }
    });

    // This could be triggered if node fails to spawn the child process
    child.on("error", (err) => {
      reject(err);
    });

    const stdin = child.stdin;

    if (stdin) {
      stdin.on("error", (err) => {
        // This captures EPIPE error
        reject(err);
      });

      child.once("spawn", () => {
        if (!stdin.writable || child.killed) {
          return reject(new Error("Failed to write to unwritable stdin"));
        }

        stdin.write(input, (error) => {
          if (error) {
            reject(error);
          }
          stdin.end();
        });
      });
    } else {
      reject(new Error("No stdin on child process"));
    }
  });
}

// execWithInputSafe: 与 execWithInput 行为一致, 但用 execFile 避免 shell 注入
export async function execWithInputSafe(
  file: string,
  args: string[],
  input: string,
  options: ExecOptions = {}
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = execFile(file, args, options, (error, stdout, stderr) => {
      if (error) {
        reject(error);
      } else {
        resolve({ stdout, stderr });
      }
    });

    child.on("error", (err) => {
      reject(err);
    });

    const stdin = child.stdin;

    if (stdin) {
      stdin.on("error", (err) => {
        reject(err);
      });

      child.once("spawn", () => {
        if (!stdin.writable || child.killed) {
          return reject(new Error("Failed to write to unwritable stdin"));
        }

        stdin.write(input, (error) => {
          if (error) {
            reject(error);
          }
          stdin.end();
        });
      });
    } else {
      reject(new Error("No stdin on child process"));
    }
  });
}

export function getPlatform() {
  return `${os.platform()}-${os.arch()}`;
}

// Returns a normalized version of cwd. Useful on windows
export function normalizedCwd() {
  return uppercaseDriveLetter(process.cwd());
}
