// The app without an API key: a scripted stand-in plays the model, and main.ts runs unchanged.
// Everything else is real: the AI SDK loop, the sandbox, the policy, your approval and the journal.
import { NoSuchModelError } from "ai";
import { scriptedModel } from "./scripted-model.ts";

const model = scriptedModel();

// The AI SDK resolves a model name such as "anthropic/claude-sonnet-5-5" through this provider.
globalThis.AI_SDK_DEFAULT_PROVIDER = {
  specificationVersion: "v4",
  languageModel: () => model,
  embeddingModel: (modelId) => {
    throw new NoSuchModelError({ modelId, modelType: "embeddingModel" });
  },
  imageModel: (modelId) => {
    throw new NoSuchModelError({ modelId, modelType: "imageModel" });
  },
};

console.log("Offline demo: a scripted model answers every question with the Globex refund.\n");
await import("./main.ts");
