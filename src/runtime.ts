let _runtime: any;

export function setTwilioSmsRuntime(runtime: any): void {
  _runtime = runtime;
}

export function getTwilioSmsRuntime(): any {
  if (!_runtime) {
    throw new Error("Twilio SMS runtime not initialized");
  }
  return _runtime;
}
