// Cloudflare Pages: every /eve/… request goes to a server that is up (see cloudflare/backends.js).
import { forward } from "../../cloudflare/backends.js";

export const onRequest = ({ request, env }) => forward(request, env);
