import type { BridgeResponse, RunRequest, RunResult, ScriptFailure } from "@forceps/lockgate-core";
import type {
  QuickJSContext,
  QuickJSHandle,
  QuickJSRuntime,
  QuickJSWASMModule,
} from "quickjs-emscripten";
import { guestSetupScript, HOST_CALL, HOST_LOG, seedFrom } from "./guest-setup.js";
import { ABORTED, failureOf, NESTED_TOO_DEEPLY, PROGRAM_FILE, timedOut } from "./script-failure.js";

const BYTES_PER_MB = 1024 * 1024;

/** Deeper guest recursion than this would overflow the WASM stack of the host. */
const GUEST_STACK_BYTES = 128 * 1024;

const RESULT_AS_JSON_TEXT = `(result) => Promise.resolve(result).then((value) => JSON.stringify(value) ?? "null")`;

/**
 * One script in one QuickJS instance.
 *
 * The WASM module belongs to this run alone and is dropped afterwards, never reused.
 * Nothing is disposed by hand: a run can end with promises still pending inside the guest,
 * and the garbage collector frees the whole instance at once.
 */
export class SandboxRun {
  private readonly runtime: QuickJSRuntime;
  private readonly context: QuickJSContext;
  private readonly result = Promise.withResolvers<RunResult>();
  private readonly deadline: number;
  private isFinished = false;

  constructor(
    quickjs: QuickJSWASMModule,
    private readonly request: RunRequest,
  ) {
    const { limits } = request;
    this.deadline = Date.now() + limits.timeoutMs;
    this.runtime = quickjs.newRuntime();
    this.runtime.setMemoryLimit(limits.memoryMb * BYTES_PER_MB);
    this.runtime.setMaxStackSize(GUEST_STACK_BYTES);
    this.runtime.setInterruptHandler(() => this.mustStopGuest());
    this.context = this.runtime.newContext();
  }

  run(): Promise<RunResult> {
    const { limits, signal } = this.request;
    const timer = setTimeout(() => this.fail(timedOut(limits)), limits.timeoutMs);
    const onAbort = () => this.fail(ABORTED);
    signal.addEventListener("abort", onAbort, { once: true });
    if (signal.aborted) onAbort();

    this.insideGuest(() => {
      this.installHostFunctions();
      this.evaluate(guestSetupScript(this.guestSetup()), "lockgate-setup.js");
      this.start();
    });

    return this.result.promise.finally(() => {
      clearTimeout(timer);
      signal.removeEventListener("abort", onAbort);
    });
  }

  private guestSetup() {
    return { startedAt: this.request.startedAt, randomSeed: seedFrom(this.request.runId) };
  }

  private mustStopGuest(): boolean {
    return this.isFinished || this.request.signal.aborted || Date.now() > this.deadline;
  }

  private installHostFunctions(): void {
    const { context } = this;
    const hostCall = context.newFunction(HOST_CALL, (tool, inputJson) =>
      this.callTool(context.getString(tool), context.getString(inputJson)),
    );
    const hostLog = context.newFunction(HOST_LOG, (level, message) => {
      const levelName = context.getString(level);
      this.request.log({
        level: levelName === "warn" || levelName === "error" ? levelName : "log",
        message: context.getString(message),
      });
    });
    context.setProp(context.global, HOST_CALL, hostCall);
    context.setProp(context.global, HOST_LOG, hostLog);
  }

  private start(): void {
    const settled = this.evaluate(RESULT_AS_JSON_TEXT, "lockgate-result.js");
    const program = this.evaluate(this.request.program, PROGRAM_FILE);
    if (settled === undefined || program === undefined) return;

    const jsonText = this.context.unwrapResult(
      this.context.callFunction(settled, this.context.undefined, program),
    );
    this.context.resolvePromise(jsonText).then((outcome) =>
      this.insideGuest(() => {
        if (outcome.error) this.fail(this.failureFrom(outcome.error));
        else
          this.finish({
            status: "completed",
            value: JSON.parse(this.context.getString(outcome.value)),
          });
      }),
    );
    this.runPendingJobs();
  }

  /** Returns nothing when the code threw: the run has failed by then. */
  private evaluate(code: string, fileName: string): QuickJSHandle | undefined {
    const evaluated = this.context.evalCode(code, fileName);
    if (evaluated.error) {
      this.fail(this.failureFrom(evaluated.error));
      return undefined;
    }
    return evaluated.value;
  }

  private callTool(tool: string, inputJson: string): QuickJSHandle {
    const answer = this.context.newPromise();
    const deliver = (response: BridgeResponse) =>
      this.insideGuest(() => {
        if (response.status === "suspend") return this.finish({ status: "suspended" });
        if (response.status === "ok") {
          answer.resolve(this.context.newString(JSON.stringify(response.output)));
        } else {
          answer.reject(this.context.newString(response.message));
        }
        this.runPendingJobs();
      });

    this.request
      .bridge({ tool, input: JSON.parse(inputJson) })
      .then(deliver, (error) => deliver({ status: "error", message: String(error) }));
    return answer.handle;
  }

  private runPendingJobs(): void {
    const jobs = this.runtime.executePendingJobs();
    if (jobs.error) this.fail(this.failureFrom(jobs.error));
  }

  /**
   * Every entry into the WASM instance goes through here.
   * Nothing enters a finished run, and a crash of the instance fails the run and not the host.
   */
  private insideGuest(action: () => void): void {
    if (this.isFinished) return;
    try {
      action();
    } catch (error) {
      this.fail(error instanceof RangeError ? NESTED_TOO_DEEPLY : { message: String(error) });
    }
  }

  private failureFrom(thrown: QuickJSHandle): ScriptFailure {
    return failureOf(this.context.dump(thrown), this.request.limits);
  }

  private fail(error: ScriptFailure): void {
    this.finish({ status: "failed", error });
  }

  private finish(result: RunResult): void {
    if (this.isFinished) return;
    this.isFinished = true;
    this.result.resolve(result);
  }
}
