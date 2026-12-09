import { describeExecutorConformance } from "@forceps/lockgate-testkit";
import { quickjs } from "./quickjs-executor.js";

describeExecutorConformance(() => quickjs());
