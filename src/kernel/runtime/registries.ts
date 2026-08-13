import {
	type Executor,
	type ExecutorRegistry,
	type Hook,
	type HookRegistry,
	KernelError,
} from "#kernel/api";

function key(id: string, version: string): string {
	return `${id}@${version}`;
}

export class RuntimeExecutorRegistry implements ExecutorRegistry {
	private readonly executors = new Map<string, Executor>();

	register(executor: Executor): this {
		const id = key(executor.id, executor.version);
		if (this.executors.has(id)) throw new KernelError("DUPLICATE_EXECUTOR", id);
		this.executors.set(id, executor);
		return this;
	}

	get(id: string, version: string): Executor | undefined {
		return this.executors.get(key(id, version));
	}
}

export class RuntimeHookRegistry implements HookRegistry {
	private readonly hooks = new Map<string, Hook>();

	register(hook: Hook): this {
		const id = key(hook.id, hook.version);
		if (this.hooks.has(id)) throw new KernelError("DUPLICATE_HOOK", id);
		this.hooks.set(id, hook);
		return this;
	}

	get(id: string, version: string): Hook | undefined {
		return this.hooks.get(key(id, version));
	}
}
