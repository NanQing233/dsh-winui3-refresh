import { c as wrapRegistration, s as wrapFallback } from "./upstream-family-Dz75pEWp.js";
import { n as expireSurplusSessions, r as surplusSessionExpiries } from "./browser-sessions-Cy5MC4jq.js";
import { i as hostOperation, r as hostLog } from "./logging-Dtuc46a_.js";
import { n as decideDesktopBrowserAccess, r as nextBrowserAccess } from "./desktop-browser-access-BOIHSQgH.js";
import WebServer from "@deepseek-ai/dsh-host-webserver";
//#region src/webserver.ts
/** Keep upstream HTTP routing while requiring Host credentials for Market routes. */
const MARKET_ROUTE = "/api/community-market";
const isMarketRoute = (path) => path === MARKET_ROUTE || path.startsWith(`${MARKET_ROUTE}/`);
var NextWebServer = class extends WebServer {
	static Config = WebServer.Config;
	browserSockets = /* @__PURE__ */ new Set();
	/** Revoke existing browser streams as well as new requests; native streams stay alive. */
	setBrowserAccess(enabled) {
		const access = nextBrowserAccess();
		if (!access) throw new Error("Native browser-access policy is unavailable");
		access.setOrdinaryBrowserEnabled(enabled);
		if (!enabled) {
			for (const socket of this.browserSockets) socket.destroy();
			this.browserSockets.clear();
		}
	}
	permits(request) {
		const access = nextBrowserAccess();
		return !access || decideDesktopBrowserAccess(access, request) !== "denied";
	}
	/** The same decision for a Fetch request, which carries the client's headers but no socket. */
	permitsFetch(request) {
		const access = nextBrowserAccess();
		return !access || decideDesktopBrowserAccess(access, {
			headers: Object.fromEntries(request.headers),
			url: request.url
		}) !== "denied";
	}
	register(route) {
		return super.register(wrapRegistration(route, this.policy(route.path)));
	}
	registerFallback(fallback) {
		return super.registerFallback(wrapFallback(fallback, this.policy("fallback")));
	}
	policy(route) {
		return {
			handler: (inner) => this.observeHttp(route, async (request, response) => {
				if (!this.permits(request)) {
					response.writeHead(403, { "cache-control": "no-store" });
					response.end("Browser access is disabled");
					return;
				}
				const expiries = surplusSessionExpiries(request.headers.cookie, request.headers.host);
				if (expiries.length > 0) response.setHeader("set-cookie", expiries);
				if (!isMarketRoute(route)) {
					await inner(request, response);
					return;
				}
				const connection = this.ctx.get("connection");
				const rejection = connection === void 0 ? 503 : connection.requestRejection(request);
				if (rejection !== void 0) {
					response.writeHead(rejection, { "cache-control": "no-store" });
					response.end("Market request authentication required");
					return;
				}
				await inner(request, response);
			}),
			resource: (inner) => {
				if (isMarketRoute(route)) throw new Error(`Market route ${route} must be a handler`);
				return async (request, peer) => {
					const end = hostOperation("host.http", "request", {
						route,
						method: request.method
					}, true);
					try {
						if (peer === void 0 && !this.permitsFetch(request)) {
							end(void 0, { status: 403 });
							return new Response("Browser access is disabled", {
								status: 403,
								headers: { "cache-control": "no-store" }
							});
						}
						const response = await inner(request, peer);
						end(void 0, { status: response.status });
						return peer === void 0 ? expireSurplusSessions(request, response) : response;
					} catch (error) {
						end(error);
						throw error;
					}
				};
			}
		};
	}
	observeHttp(route, handler) {
		return async (request, response) => {
			const end = hostOperation("host.http", "request", {
				route,
				method: request.method ?? ""
			}, true);
			const finish = () => {
				end(void 0, {
					status: response.statusCode,
					aborted: !response.writableFinished
				});
				response.off("finish", finish);
				response.off("close", finish);
			};
			response.once("finish", finish);
			response.once("close", finish);
			try {
				await handler(request, response);
			} catch (error) {
				response.off("finish", finish);
				response.off("close", finish);
				end(error);
				throw error;
			}
		};
	}
	registerUpgrade(route) {
		return super.registerUpgrade({
			...route,
			handler: (request, socket, head) => {
				hostLog({
					source: "host.http",
					event: "upgrade",
					fields: { route: route.path },
					developer: true
				});
				if (!this.permits(request)) {
					socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");
					return;
				}
				const access = nextBrowserAccess();
				if (access && decideDesktopBrowserAccess(access, request) === "browser") {
					this.browserSockets.add(socket);
					socket.once("close", () => this.browserSockets.delete(socket));
				}
				return route.handler(request, socket, head);
			}
		});
	}
};
//#endregion
export { NextWebServer as default };
