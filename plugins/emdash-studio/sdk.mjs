// Validate the complete extension at registration, before serving any requests.
export const defineAbility = (definition) => ({ ...definition, kind: "local" });
export const defineModelAbility = (definition) => ({ ...definition, kind: "model" });
export const defineExtension = (extension) => ({ ...extension, abilities: [...extension.abilities] });

export class StudioError extends Error {
	constructor(code, message, status = 400, details) {
		super(message);
		this.name = "StudioError";
		this.code = code;
		this.status = status;
		if (details) this.details = details;
	}
}
