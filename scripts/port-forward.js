#!/usr/bin/env node
'use strict';

// Browser automation has access to signed-in sessions. Do not publish it on
// a LAN or tunnel. The authenticated stdio bridge is the supported client.
console.error('MCP network forwarding and public tunneling are disabled for security.');
console.error('Enable MCP in Adion, then connect a trusted local client using scripts/mcp-server.js over stdio.');
process.exitCode = 1;
