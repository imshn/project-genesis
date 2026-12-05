/** Error types shared across packages. */
export class GenesisError extends Error {
  constructor(
    message: string,
    readonly code: string,
  ) {
    super(message);
    this.name = 'GenesisError';
  }
}

export class ValidationError extends GenesisError {
  constructor(
    message: string,
    readonly issues: readonly string[] = [],
  ) {
    super(message, 'VALIDATION');
    this.name = 'ValidationError';
  }
}

export class SimulationError extends GenesisError {
  constructor(message: string) {
    super(message, 'SIMULATION');
    this.name = 'SimulationError';
  }
}
