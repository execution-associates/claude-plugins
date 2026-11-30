// The untouched page HTML, captured by the entry module before anything
// renders. Every artboard loads it as its srcdoc with a config in front.
let template = ""
export const setTemplate = (html: string) => { template = html }
export const getTemplate = () => template
