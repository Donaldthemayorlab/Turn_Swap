// Keeps the chat going when a free AI model is full. site.js attaches it to the chat.
//
// Everyone who uses a free model on OpenRouter shares it, so it often answers "busy"
// (HTTP 429). The runtime shows the visitor that as an error. This asks another free
// model instead. The runtime itself is not changed.

/**
 * Asks other free models when the visitor's free model is full.
 *
 * A visitor may type a private reason. So it only moves on by itself to models whose
 * hosts don't train on messages, and asks before it uses one whose host records them.
 * Visitors who use a paid model or another AI provider are not affected.
 */
export class FreeModels {
  /**
   * Free models that can use this site's actions and whose hosts don't train on messages,
   * in the order to ask them. Check a host's data policy before you add its model.
   */
  static PRIVATE = [
    "z-ai/glm-5.3:free",
    "google/gemma-4-31b-it:free",
    "google/gemma-4-26b-a4b-it:free",
  ];

  /**
   * The free model to offer when the others are full. NVIDIA records its messages.
   */
  static RECORDED = "nvidia/nemotron-3.5-lightning:free";

  /**
   * What the chat says when the visitor doesn't want to use RECORDED.
   */
  static DECLINED = "Nothing was sent to NVIDIA. The other free models are full right now. Try again in a few minutes, or tap the months above to rank them yourself.";

  /**
   * @param {Function} send  The runtime's function that asks the AI provider for one reply.
   * @param {Function} report  Called with true when a model is full and another is being asked, and
   *   with false when that is over.
   * @param {Function} ask  Asks the visitor whether to use RECORDED. It returns a promise of true or
   *   false.
   */
  constructor(send, report, ask) {
    this.send = send;
    this.report = report;
    this.ask = ask;
    // The model that answered last. It is asked first from then on.
    this.answered = "";
    this.recordedAllowed = false;
  }

  /**
   * Add the other free models to a chat that uses OpenRouter. Leave any other chat as it is.
   *
   * @param {Object} llm  The runtime's connection to the visitor's AI provider.
   * @param {Function} report  See the constructor.
   * @param {Function} ask  See the constructor.
   */
  static attach(llm, report, ask) {
    if (!String(llm.baseUrl).startsWith("https://openrouter.ai/")) {
      return;
    }
    const models = new FreeModels(llm.chat.bind(llm), report, ask);
    llm.chat = models.chat.bind(models);
  }

  /**
   * Ask for one reply, from the visitor's own model if it has room.
   *
   * @param {Object} request  The runtime's request, with the model and the messages.
   * @returns {Promise<Object>} The first reply a model gives.
   * @throws {Error} When no model is left to ask, or at once for any other problem, such as
   *   a key that is not accepted.
   */
  async chat(request) {
    if (!String(request.model).endsWith(":free")) {
      return this.send(request);
    }
    const first = this.answered || request.model;
    let switched = false;
    try {
      for (const model of new Set([first, request.model, ...FreeModels.PRIVATE])) {
        try {
          return await this.askModel(model, request);
        } catch (error) {
          if (!FreeModels.isUnavailable(error)) {
            throw error;
          }
          switched = true;
          this.report(true);
        }
      }
      this.recordedAllowed = this.recordedAllowed || await this.ask();
      if (!this.recordedAllowed) {
        throw new Error(FreeModels.DECLINED);
      }
      return await this.askModel(FreeModels.RECORDED, request);
    } finally {
      if (switched) {
        this.report(false);
      }
    }
  }

  /**
   * Ask one model, and remember it when it answers.
   *
   * @param {string} model  The model's name on OpenRouter.
   * @param {Object} request  The runtime's request.
   * @returns {Promise<Object>} The model's reply.
   */
  async askModel(model, request) {
    const reply = await this.send({ ...request, model });
    this.answered = model;
    return reply;
  }

  /**
   * Tell whether another free model could still answer.
   *
   * A visitor who has used up their own free requests also gets HTTP 429. Every free model
   * would refuse them, so that is not a reason to ask another one.
   *
   * @param {Error} error  The error from the runtime.
   * @returns {boolean} True when this model is full, down or no longer offered.
   */
  static isUnavailable(error) {
    if (error?.code !== "LLM_HTTP_ERROR") {
      return false;
    }
    if (error.status === 429) {
      return error.body.includes("upstream_provider_shared_pool");
    }
    return error.status === 404 || error.status >= 500;
  }
}
