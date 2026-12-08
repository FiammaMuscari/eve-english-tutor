import { disableTool } from "eve/tools";

// Flamingo is a conversation tutor and never needs the web. eve's default web_search tool
// sends Google's search grounding on every Gemini call, which the free tier doesn't cover (429).
export default disableTool();
