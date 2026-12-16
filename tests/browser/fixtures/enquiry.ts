// Include the allowlisted project origin on form POSTs, never the events endpoint.
export const enquiryPost = /\/api\/enquiry(?:\?.*)?$/;
export const enquiryOrAlexPost = /\/api\/(?:enquiry|alex\/(?:enquiry|booking))(?:\?.*)?$/;
