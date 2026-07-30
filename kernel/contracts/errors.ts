/** Stable errors exposed by the Kernel public facade. */
export class IntentTestError extends Error {
	constructor(
		readonly code: string,
		message: string,
	) {
		super(message);
		this.name = "IntentTestError";
	}
}
