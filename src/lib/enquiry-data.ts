export interface Enquiry {
	subject: string;
	name: string;
	email: string;
	phone: string;
	website: string;
	timeline: string;
	platform: string;
	needs: string[];
	notes: string;
	page: string;
}

export interface ParsedEnquiry {
	spam: boolean;
	errors: Record<string, string>;
	enquiry?: Enquiry;
	/** Bounded values retained for an ordinary form's validation retry. Never delivered. */
	draft?: Enquiry;
}

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const US_PHONE = /^(?:\+?1)?[2-9]\d{9}$/;
// Address autofill identified the former company_site field as an organization on both forms.
export const ENQUIRY_HONEYPOT = "lf_check";
export const ENQUIRY_FAILURE = "We couldn't send this. Your details are still here, so try again.";
const text = (value: FormDataEntryValue | null, max: number) =>
	typeof value === "string" ? value.replace(/\r\n?/g, "\n").trim().slice(0, max) : "";
const line = (value: FormDataEntryValue | null, max: number) => text(value, max).replace(/\s*\n\s*/g, " ");

/** Ten digits with an area code. Browsers can fill in +1 or 1 first, and brackets, spaces, dots or hyphens between. */
const isUSPhone = (phone: string) => US_PHONE.test(phone.replace(/[^\d+]/g, ""));

/** The form's script and the endpoint share these rules, so a field gets the same message from either. */
export function enquiryErrors({ name, email, phone }: Pick<Enquiry, "name" | "email" | "phone">, validPhone = isUSPhone) {
	const errors: Record<string, string> = {};
	if (!name) errors.name = "Enter your name.";
	if (!email) errors.email = "Enter your email address.";
	else if (!EMAIL.test(email)) errors.email = "Enter a full email address, such as name@example.com.";
	if (phone && !validPhone(phone)) errors.phone = "Enter a phone number with its area code, or leave this blank.";
	return errors;
}

export function parseEnquiry(form: FormData, page: string, validPhone?: (phone: string) => boolean): ParsedEnquiry {
	const spam = Boolean(text(form.get(ENQUIRY_HONEYPOT), 200));

	const enquiry: Enquiry = {
		subject: line(form.get("subject"), 120) || "Website enquiry",
		name: line(form.get("name"), 120),
		email: line(form.get("email"), 200),
		phone: line(form.get("phone"), 40),
		website: line(form.get("website"), 200),
		timeline: line(form.get("timeline"), 80),
		platform: line(form.get("platform"), 80),
		needs: form
			.getAll("needs")
			.map((value) => line(value, 80))
			.filter(Boolean)
			.slice(0, 12),
		notes: text(form.get("notes"), 5000),
		page,
	};

	const errors = enquiryErrors(enquiry, validPhone);
	return Object.keys(errors).length ? { spam, errors, draft: enquiry } : { spam, errors, enquiry };
}
