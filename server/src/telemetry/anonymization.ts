// This file and client/src/telemetry/anonymization.ts are identical, at some point we may consider merging them

/* eslint-disable @typescript-eslint/strict-boolean-expressions */
import { createHash } from "crypto";
import { Event, Exception } from "@sentry/core";

type RequestData = NonNullable<Event["request"]>;

const ANONYMIZED_FILE = "<user-file>";

export function anonymizeEvent<TEvent extends Event>(event: TEvent): TEvent {
  const scrubbedEvent: TEvent = {
    ...event,
    message: anonymizeString(event.message), // Scrub message
    server_name: undefined, // Remove server_name
    breadcrumbs: anonymizeBreadcrumbs(event.breadcrumbs), // Anonimized breadcrumbs
    exception: anonymizeExceptions(event.exception), // Anonimized exception
    user: anonymizeUser(event.user), // Anonimized user
    request: anonymizeRequest(event.request), // Anonimized request
  };

  return scrubbedEvent;
}

function anonymizeString(str?: string): string | undefined {
  if (str === undefined) {
    return undefined;
  }

  const pathRegex = /\S+[/\\]\S+/g;
  const internalRegex = /.*nomicfoundation\.hardhat-solidity[^(\\|/)]*/;

  return str.replace(pathRegex, (match) => {
    if (internalRegex.test(match) && match.endsWith(".js")) {
      return `<extension-root>${match.replace(internalRegex, "")}`;
    } else {
      return ANONYMIZED_FILE;
    }
  });
}

// 一次性匿名 ID, 用 salt 避免反向查询原始 user.id
function hashId(id: string): string {
  return createHash("sha256")
    .update(`${id}hardhat-solidity-salt`)
    .digest("hex")
    .slice(0, 16);
}

function anonymizeBreadcrumbs(
  breadcrumbs?: Event["breadcrumbs"]
): Event["breadcrumbs"] {
  if (breadcrumbs === undefined) {
    return undefined;
  }

  return breadcrumbs.map((breadcrumb) => {
    // 清理 data 字段, 避免泄露路径/URL/token 等敏感数据
    const data = breadcrumb.data;
    const cleanedData: Record<string, string> = {};
    if (data !== undefined) {
      for (const [key, value] of Object.entries(data)) {
        if (typeof value === "string") {
          cleanedData[key] = anonymizeString(value) ?? "";
        } else {
          cleanedData[key] = "<non-string>";
        }
      }
    }

    return {
      ...breadcrumb,
      message: anonymizeString(breadcrumb.message),
      data: cleanedData,
    };
  });
}

function anonymizeExceptions(
  exception?: Event["exception"]
): Event["exception"] {
  if (exception?.values === undefined) {
    return exception;
  }

  return {
    values: exception.values.map((exceptionValue) => {
      return {
        ...exceptionValue,
        value: anonymizeString(exceptionValue.value),
        module: anonymizeString(exceptionValue.module),
        stacktrace: anonymizeStackTrace(exceptionValue.stacktrace),
      };
    }),
  };
}

function anonymizeUser(user?: Event["user"]): Event["user"] {
  if (user === undefined) {
    return user;
  }

  return {
    ...user,
    // 显式置空敏感字段, 防止原始 IP/邮箱/用户名外泄
    ip_address: undefined,
    username: undefined,
    email: undefined,
    // 对保留的 id 做单向哈希, 关联分析但不暴露原始标识
    id: user.id !== undefined && user.id !== null ? hashId(String(user.id)) : undefined,
  };
}

function anonymizeRequest(request?: RequestData): RequestData | undefined {
  if (request === undefined) {
    return undefined;
  }

  // 清空 url/query_string/headers/cookies, 这些字段常包含 token/会话信息
  return {
    ...request,
    url: undefined,
    query_string: undefined,
    headers: undefined,
    cookies: undefined,
  };
}

function anonymizeStackTrace(
  stacktrace?: Exception["stacktrace"]
): Exception["stacktrace"] {
  if (stacktrace?.frames === undefined) {
    return stacktrace;
  }

  return {
    frames: stacktrace.frames.map((frame) => {
      return {
        ...frame,
        filename: anonymizeString(frame.filename),
        abs_path: anonymizeString(frame.abs_path),
        module: anonymizeString(frame.module),
      };
    }),
  };
}
