/** Sarvam only (project rule): the production Mistral fallback is switched off here. */
export class Mistral {
  constructor(_o?: unknown) {}
  chat = {
    complete: async () => {
      throw new Error("Mistral is not used in this app; Sarvam only.");
    },
  };
}
