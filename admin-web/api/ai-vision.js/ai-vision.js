// AI Smart Block — POST /api/ai-vision
//
// Thin alias of ./ai-check: the same handler serves both routes, so
// POST /api/ai-vision with an { image } body runs the same cloud
// vision check as POST /api/ai-check. Kept as a separate file so
// Vercel maps the /api/ai-vision route to it.

"use strict";

module.exports = require("./ai-check");
