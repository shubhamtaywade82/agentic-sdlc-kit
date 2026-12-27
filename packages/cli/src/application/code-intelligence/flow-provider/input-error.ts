// packages/cli/src/application/code-intelligence/flow-provider/input-error.ts

/**
 * The provider's tool does not take these arguments, so nothing was asked. An installed provider can be older
 * than the kit, and a caller may then ask the question in a form that the older one knows.
 */
export class ProviderInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ProviderInputError';
  }
}
