export interface PublishedFile {
	target: string;
	content: string;
	expectedCurrentDigest?: string | null;
	immutable?: boolean;
}

export interface PublicationRequest {
	stageScope: string;
	idempotencyKey: string;
	files: PublishedFile[];
}

export interface PublicationResult {
	transactionId: string;
	files: Array<{ target: string; digest: string }>;
}

/**
 * Business-neutral multi-file publication boundary. Stage repositories own
 * validation and interpretation; this port only coordinates durable files.
 */
export interface PublicationTransaction {
	withReadLock<T>(stageScope: string, read: () => Promise<T>): Promise<T>;
	getCommitted(
		stageScope: string,
		idempotencyKey: string,
	): Promise<PublicationResult | undefined>;
	commit(request: PublicationRequest): Promise<PublicationResult>;
	recover(stageScope: string): Promise<void>;
}
