import { describeExecutorConformance } from "@lockgate/testkit";
import { quickjs } from "./quickjs-executor.js";

describeExecutorConformance(() => quickjs());
