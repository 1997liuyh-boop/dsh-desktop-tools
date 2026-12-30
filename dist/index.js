import { i as installOrbAvatarFromBytes, l as readCustomOrbAvatarDataUrl, u as restoreOrbAvatar } from "./orb-avatar-DgC5zfjx.js";
import { i as writeDesktopToolsConfig, n as parseDesktopToolsConfig, r as readDesktopToolsConfig, t as DESKTOP_TOOLS_CONFIG_FILE } from "./desktop-tools-config-3G2LrnvZ.js";
import { n as locateKoffiPlatform } from "./koffi-platform-C2YCpT9s.js";
import { t as HistoryStore } from "./capture-history-store-t4vXVh7L.js";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import z from "@deepseek-ai/schemastery";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { Remote, TypertRemoteService } from "@deepseek-ai/dsh-typert-protocol";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { SessionId } from "@deepseek-ai/dsh-session/types";
// source/apps/desktop/src/desktop-diagnostics.ts
const FEATURES = [
	["selection", "feature-selection"],
	["floatingBall", "feature-floatingBall"],
	["capture", "feature-capture"]
];
/** @param config 当前配置。 @param id 功能。 @returns 配置中是否要求启用该功能。 */
function featureWanted(config, id) {
	if (id === "capture") return config.screenshot.enabled || config.recording.enabled;
	return id === "selection" ? config.selection.enabled : config.floatingBall.enabled;
}
/** @param version Electron 版本号。 @returns 主版本号。 */
function major(version) {
	return version.split(".")[0] ?? version;
}
function electronItem(electron) {
	if (electron.kind === "missing") return {
		id: "electron",
		status: "error",
		message: "diagElectronMissing",
		values: { tried: electron.candidates.join("\n") }
	};
	if (!electron.exists) return {
		id: "electron",
		status: "error",
		message: "diagElectronNotFound",
		values: { path: electron.path }
	};
	return {
		id: "electron",
		status: "ok",
		message: electron.kind === "dev" ? "diagElectronDev" : electron.kind === "configured" ? "diagElectronConfigured" : "diagElectronFound",
		values: { path: electron.path }
	};
}
function versionItem(host, helper) {
	if (host === void 0 || helper === void 0) return {
		id: "electron-version",
		status: "skip",
		message: "diagElectronVersionUnknown"
	};
	const values = {
		host,
		helper
	};
	if (major(host) !== major(helper)) return {
		id: "electron-version",
		status: "warn",
		message: "diagElectronVersionMismatch",
		values
	};
	return {
		id: "electron-version",
		status: "ok",
		message: "diagElectronVersionMatch",
		values
	};
}
function koffiItem(koffi, platform) {
	if (koffi.packageName === void 0) return {
		id: "native-module",
		status: "skip",
		message: "diagNativeUnsupported",
		values: { platform }
	};
	if (koffi.path === void 0) return {
		id: "native-module",
		status: "error",
		message: "diagNativeMissing",
		values: {
			name: koffi.packageName,
			error: koffi.error ?? ""
		}
	};
	return {
		id: "native-module",
		status: "ok",
		message: "diagNativeFound",
		values: { name: koffi.packageName }
	};
}
function runtimeItem(input) {
	const { snapshot } = input;
	const wanted = FEATURES.some(([id]) => featureWanted(snapshot.config, id));
	const firstError = input.runtimeError ?? FEATURES.map(([id]) => snapshot.features[id].error).find((item) => item !== void 0) ?? "";
	if (snapshot.runtime === "running") return {
		id: "runtime",
		status: "ok",
		message: "diagRuntimeRunning"
	};
	if (snapshot.runtime === "degraded") return {
		id: "runtime",
		status: "error",
		message: "diagRuntimeDegraded",
		values: { error: firstError },
		fix: "restart"
	};
	if (!wanted) return {
		id: "runtime",
		status: "skip",
		message: "diagRuntimeIdle"
	};
	return {
		id: "runtime",
		status: "error",
		message: "diagRuntimeStopped",
		values: { error: firstError },
		fix: "restart"
	};
}
function featureItems(snapshot) {
	return FEATURES.map(([feature, id]) => {
		const status = snapshot.features[feature];
		if (status.phase === "error") return {
			id,
			status: "error",
			message: "diagFeatureError",
			values: { error: status.error ?? "" },
			fix: "restart"
		};
		if (status.phase === "starting") return {
			id,
			status: "warn",
			message: "diagFeatureStarting"
		};
		if (status.phase === "active") return {
			id,
			status: "ok",
			message: "diagFeatureActive"
		};
		return featureWanted(snapshot.config, feature) ? {
			id,
			status: "error",
			message: "diagFeatureNotRunning",
			fix: "restart"
		} : {
			id,
			status: "skip",
			message: "diagFeatureDisabled"
		};
	});
}
function shortcutItem(input) {
	const shortcuts = input.shortcuts;
	if (shortcuts === void 0) return {
		id: "shortcuts",
		status: "skip",
		message: "diagShortcutsInactive"
	};
	if (shortcuts.status === void 0) return {
		id: "shortcuts",
		status: "warn",
		message: "diagShortcutsUnknown",
		values: { error: shortcuts.error ?? "" }
	};
	const { registered, failed } = shortcuts.status;
	if (failed.length === 0) return registered.length === 0 ? {
		id: "shortcuts",
		status: "ok",
		message: "diagShortcutsNone"
	} : {
		id: "shortcuts",
		status: "ok",
		message: "diagShortcutsOk",
		values: { list: registered.join(", ") }
	};
	const occupied = failed.filter((item) => item.reason === "occupied").map((item) => item.accelerator);
	const invalid = failed.filter((item) => item.reason === "invalid").map((item) => item.accelerator);
	return {
		id: "shortcuts",
		status: "warn",
		message: occupied.length > 0 && invalid.length > 0 ? "diagShortcutsFailed" : occupied.length > 0 ? "diagShortcutsOccupied" : "diagShortcutsInvalid",
		values: {
			occupied: occupied.join(", "),
			invalid: invalid.join(", ")
		}
	};
}
function visionItem(snapshot) {
	if (!featureWanted(snapshot.config, "capture")) return {
		id: "vision",
		status: "skip",
		message: "diagVisionNotNeeded"
	};
	const { state, version } = snapshot.vision;
	const values = { version: version ?? "" };
	if (state === "ready") return {
		id: "vision",
		status: "ok",
		message: "diagVisionReady"
	};
	if (state === "missing") return {
		id: "vision",
		status: "warn",
		message: "diagVisionMissing",
		fix: "install-vision"
	};
	if (state === "disabled") return {
		id: "vision",
		status: "warn",
		message: "diagVisionDisabled",
		values,
		fix: "install-vision"
	};
	if (state === "tool-off") return {
		id: "vision",
		status: "warn",
		message: "diagVisionToolOff",
		values
	};
	return {
		id: "vision",
		status: "skip",
		message: "diagVisionUnknown"
	};
}
function permissionItems(input) {
	return [[
		"screen",
		"permission-screen",
		"open-screen"
	], [
		"accessibility",
		"permission-accessibility",
		"open-accessibility"
	]].map(([right, id, fix]) => {
		if (input.platform !== "darwin") return {
			id,
			status: "skip",
			message: "diagPermissionNotNeeded"
		};
		const granted = input.permissions?.[right];
		if (granted === void 0) return {
			id,
			status: "skip",
			message: "diagPermissionUnknown"
		};
		return granted ? {
			id,
			status: "ok",
			message: "diagPermissionGranted"
		} : {
			id,
			status: "warn",
			message: "diagPermissionDenied",
			fix
		};
	});
}
/**
* 根据采集到的数据生成诊断结论。
* @param input 配置、可执行文件、原生模块、运行状态等采集结果。
* @returns 按检查顺序排列的诊断项。
*/
function buildDiagnostics(input) {
	return [
		input.config.error === void 0 ? {
			id: "config",
			status: "ok",
			message: "diagConfigOk",
			values: { path: input.config.path }
		} : {
			id: "config",
			status: "error",
			message: "diagConfigError",
			values: {
				path: input.config.path,
				error: input.config.error
			}
		},
		electronItem(input.electron),
		versionItem(input.hostElectron, input.helperElectron),
		koffiItem(input.koffi, input.platform),
		runtimeItem(input),
		...featureItems(input.snapshot),
		shortcutItem(input),
		visionItem(input.snapshot),
		...permissionItems(input)
	];
}
// source/apps/desktop/native-extension-runtime/capture-vision.ts
/** Host 侧对前置插件 dsh-vision-router 的检测、一键安装与 OCR 调用。 */
/** 前置插件的 npm 包名。 */
const VISION_ROUTER_PACKAGE = "dsh-vision-router";
const MAX_OCR_BYTES = 3e7;
function isRecord$1(value) {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}
/**
* 读取 vision-router 当前状态。
* @param ctx Host 上下文。
* @returns 可调用、未安装、未启用或视觉工具关闭。
*/
async function captureVisionStatus(ctx) {
	if (ctx.get("tools")?.get("vision_ocr") !== void 0) return { state: "ready" };
	const manager = ctx.get("pluginManager");
	if (manager === void 0) return { state: "unknown" };
	try {
		const bundle = (await manager.listBundles()).find((item) => item.name === VISION_ROUTER_PACKAGE);
		const version = bundle?.version === void 0 ? {} : { version: bundle.version };
		if (bundle === void 0 || !bundle.installed) return { state: "missing" };
		return {
			state: bundle.enabled ? "tool-off" : "disabled",
			...version
		};
	} catch {
		return { state: "unknown" };
	}
}
/**
* 用户确认后安装并启用 vision-router。
* @param ctx Host 上下文。
* @returns 是否需要重启 DSH 才能生效。
*/
async function installCaptureVision(ctx) {
	const manager = ctx.get("pluginManager");
	if (manager === void 0) throw new Error(`当前 DSH 未提供插件管理器，请在终端运行 dsh plugin add ${VISION_ROUTER_PACKAGE}`);
	const before = await captureVisionStatus(ctx);
	const result = before.state === "disabled" ? await manager.setBundleEnabled(VISION_ROUTER_PACKAGE, true) : before.state === "missing" || before.state === "unknown" ? await manager.installBundle(VISION_ROUTER_PACKAGE) : void 0;
	if (result !== void 0 && (result.application === "failed" || result.application === "cancelled")) throw new Error(`安装 ${VISION_ROUTER_PACKAGE} 未完成（${result.application}），请在 DSH 插件管理中查看原因`);
	const status = await captureVisionStatus(ctx);
	return {
		status,
		restartRequired: status.state !== "ready"
	};
}
/** 从工具结果中取出 vision-router 的 JSON 文本。 */
function ocrPayload(result) {
	if (!isRecord$1(result)) throw new Error("OCR 工具没有返回结果");
	if (result.isError === true) {
		const error = isRecord$1(result.error) && typeof result.error.message === "string" ? result.error.message : "OCR 工具执行失败";
		throw new Error(error);
	}
	const candidates = [result.value];
	if (Array.isArray(result.content)) candidates.push(result.content.map((block) => isRecord$1(block) && typeof block.text === "string" ? block.text : "").join(""));
	for (const candidate of candidates) {
		if (isRecord$1(candidate)) return candidate;
		if (typeof candidate === "string" && candidate.trim() !== "") try {
			const parsed = JSON.parse(candidate);
			if (isRecord$1(parsed)) return parsed;
		} catch {
			return {
				text: candidate,
				engine: "unknown"
			};
		}
	}
	throw new Error("OCR 工具返回了无法识别的结果");
}
/**
* 调用 vision-router 识别 PNG 中的文字；临时文件写在 profile 内并在结束后删除。
* @param ctx Host 上下文。
* @param png 图片字节。
* @param long 是否为长截图（使用分片识别）。
* @param signal 取消信号。
* @returns 识别文本。
*/
async function runCaptureOcr(ctx, png, long, signal) {
	if (png.byteLength === 0 || png.byteLength > MAX_OCR_BYTES) throw new Error("待识别图片为空或超过 30 MB");
	const tools = ctx.get("tools");
	const name = long ? "vision_long_screenshot_ocr" : "vision_ocr";
	if (tools?.get(name) === void 0) throw new Error(`需要启用 ${VISION_ROUTER_PACKAGE} 并打开其视觉工具`);
	const directory = join(ctx.profileContext.dir, "desktop-tools", "ocr");
	await mkdir(directory, { recursive: true });
	const path = join(directory, `capture-${randomUUID()}.png`);
	try {
		await writeFile(path, png, { flag: "wx" });
		const payload = ocrPayload((await tools.execute({
			calls: [{
				type: "tool-call",
				id: randomUUID(),
				name,
				arguments: JSON.stringify({
					image: path,
					engine: "auto"
				})
			}],
			signal
		})).results[0]?.result);
		if (payload.ok === false) throw new Error(typeof payload.message === "string" ? payload.message : typeof payload.code === "string" ? payload.code : "OCR 识别失败");
		return {
			text: (typeof payload.text === "string" ? payload.text : typeof payload.markdown === "string" ? payload.markdown : "").trim(),
			engine: typeof payload.engine === "string" ? payload.engine : "unknown",
			uncertain: payload.uncertain === true
		};
	} finally {
		await rm(path, { force: true }).catch(() => {});
	}
}
// source/apps/desktop/native-extension-runtime/helper-executable.ts
/** 桌面工具辅助进程的可执行文件选择（独立模块，便于单测）。 */
/**
* 选出启动辅助进程的 Electron 可执行文件。
* 打包安装的 DSH（如 D:\deepseek-harness\DeepSeek Harness.exe）同级 resources 下有 app.asar，
* 这类可执行文件总是启动自带应用、忽略脚本参数，不能用来跑 helper.js；此时改用独立 Electron：
* 依次尝试 DSH_DESKTOP_TOOLS_ELECTRON 环境变量与 $DSH_HOME/electron（dsh-pet 等插件共用的落地目录）。
* 开发模式下 DSH 由裸 electron.exe 启动，直接复用 process.execPath。
* @param configured 插件设置中显式指定的路径。
* @param execPath 当前宿主进程的可执行文件。
* @param env 环境变量。
* @param exists 文件存在判断（测试可替换）。
* @returns 可用的可执行文件路径。
*/
function resolveHelperExecutable(configured, execPath, env, exists = existsSync) {
	if (configured) return configured;
	if (!isPackagedHost(execPath, exists)) return execPath;
	const candidates = helperExecutableCandidates(env);
	const found = candidates.find((item) => exists(item));
	if (found) return found;
	throw new Error("当前 DSH 为打包安装，不能直接用宿主程序启动桌面工具辅助进程；请在插件设置 electronExecutable 中填写独立 Electron 的路径，或设置环境变量 DSH_DESKTOP_TOOLS_ELECTRON。已尝试：" + candidates.join("、"));
}
/**
* 判断宿主是否为打包安装的 DSH（可执行文件同级 resources 下存在 app.asar）。
* @param execPath 宿主可执行文件。
* @param exists 文件存在判断（测试可替换）。
* @returns 打包安装时为 true，裸 Electron 开发模式为 false。
*/
function isPackagedHost(execPath, exists = existsSync) {
	return exists(join(dirname(execPath), "resources", "app.asar"));
}
/**
* 打包安装时依次尝试的独立 Electron 路径。
* @param env 环境变量。
* @returns DSH_DESKTOP_TOOLS_ELECTRON（如有）与 $DSH_HOME/electron 下的可执行文件。
*/
function helperExecutableCandidates(env) {
	const binary = process.platform === "win32" ? "electron.exe" : process.platform === "darwin" ? join("Electron.app", "Contents", "MacOS", "Electron") : "electron";
	return [env.DSH_DESKTOP_TOOLS_ELECTRON, join(env.DSH_HOME ?? join(homedir(), ".dsh"), "electron", binary)].filter((item) => typeof item === "string" && item.length > 0);
}
// source/apps/desktop/native-extension-runtime/desktop-tools-service.ts
/** Host 侧桌面工具配置、功能生命周期与 Remote 接口。 */
/** @param value 辅助进程返回值。 @returns 是否为快捷键注册状态。 */
function isShortcutStatus(value) {
	if (typeof value !== "object" || value === null) return false;
	const record = value;
	return Array.isArray(record.registered) && Array.isArray(record.failed);
}
/** @param error 任意异常。 @returns 可展示的错误信息。 */
function errorText(error) {
	return error instanceof Error ? error.message : String(error);
}
const FEATURE_ORDER = [
	"capture",
	"selection",
	"floatingBall"
];
/** 配置写入成功与原生功能应用成功分别报告，单项启动失败不会阻止其他功能。 */
var DesktopToolsController = class {
	options;
	config;
	runtime;
	releases = /* @__PURE__ */ new Map();
	statuses = /* @__PURE__ */ new Map();
	queue = Promise.resolve();
	runtimeError;
	closed = false;
	vision = { state: "unknown" };
	/** @param options profile、包目录和辅助进程工厂。 */
	constructor(options) {
		this.options = options;
		this.config = readDesktopToolsConfig(options.profileDir);
		for (const id of FEATURE_ORDER) this.statuses.set(id, { phase: "disabled" });
	}
	/** @returns 当前配置与实际运行状态。 */
	snapshot() {
		const features = Object.fromEntries(FEATURE_ORDER.map((id) => [id, this.statuses.get(id) ?? { phase: "disabled" }]));
		const states = Object.values(features);
		return {
			config: parseDesktopToolsConfig(this.config),
			platform: process.platform,
			vision: this.vision,
			runtime: this.runtime === void 0 ? "stopped" : this.runtimeError !== void 0 || states.some((item) => item.phase === "error") ? "degraded" : "running",
			features
		};
	}
	/** @returns 首次后台应用完成后的状态。 */
	start() {
		return this.exclusive(() => this.reconcile());
	}
	/** 从最新配置停用指定功能，保留辅助进程刚保存的模型等设置。 */
	disableFeature(feature) {
		return this.exclusive(async () => {
			const current = readDesktopToolsConfig(this.options.profileDir);
			this.config = feature === "capture" ? {
				...current,
				screenshot: {
					...current.screenshot,
					enabled: false
				},
				recording: {
					...current.recording,
					enabled: false
				}
			} : {
				...current,
				[feature]: {
					...current[feature],
					enabled: false
				}
			};
			writeDesktopToolsConfig(this.options.profileDir, this.config);
			return this.apply();
		});
	}
	/** @param input 完整的新配置。 @returns 保存与应用结果。 */
	async update(input) {
		const config = parseDesktopToolsConfig(input);
		writeDesktopToolsConfig(this.options.profileDir, config);
		this.config = config;
		try {
			const snapshot = await this.exclusive(() => this.apply());
			const applied = this.isApplied(snapshot);
			const failed = applied ? (await this.readShortcuts())?.status?.failed ?? [] : [];
			return {
				saved: true,
				applied,
				snapshot,
				...failed.length === 0 ? {} : { shortcutFailures: failed }
			};
		} catch (error) {
			this.options.ctx.logger.error("桌面工具已保存但应用失败: %s", error instanceof Error ? error.message : String(error));
			return {
				saved: true,
				applied: false,
				snapshot: this.snapshot()
			};
		}
	}
	/** @returns 重新创建辅助进程后的状态。 */
	restart() {
		return this.exclusive(() => this.reconcile());
	}
	/**
	* 清空截图历史。直接在 Host 中删除目录，截图录屏未运行时也能清空；之后通知已打开的历史窗刷新。
	* @returns 清空结果。
	*/
	async clearHistory() {
		new HistoryStore(join(this.options.profileDir, "desktop-tools", "history")).clear();
		if (this.runtime !== void 0 && this.statuses.get("capture")?.phase === "active") await this.runtime.command("history-changed", {}).catch((error) => {
			this.options.ctx.logger.warn("通知历史窗刷新失败: %s", errorText(error));
		});
		return { cleared: true };
	}
	/** @param preference DSH 新的语言偏好；辅助进程未运行时忽略，下次启动会读取最新值。 */
	async localeChanged(preference) {
		if (this.runtime === void 0 || this.releases.size === 0) return;
		await this.runtime.command("locale-changed", { preference });
	}
	/** @returns 重新读取前置视觉插件状态后的快照。 */
	async refreshedSnapshot() {
		try {
			this.config = readDesktopToolsConfig(this.options.profileDir);
		} catch (error) {
			this.options.ctx.logger.warn("桌面工具配置重新读取失败，沿用缓存: %s", errorText(error));
		}
		this.vision = await captureVisionStatus(this.options.ctx);
		return this.snapshot();
	}
	/** @returns 安装或启用 dsh-vision-router 后的状态与是否需要重启。 */
	async installVision() {
		const result = await installCaptureVision(this.options.ctx);
		this.vision = result.status;
		return {
			snapshot: this.snapshot(),
			restartRequired: result.restartRequired
		};
	}
	/** @returns 逐项诊断结果与运行环境摘要。 */
	async diagnose() {
		const snapshot = await this.refreshedSnapshot();
		const host = this.options.host ?? {};
		const exists = host.exists ?? existsSync;
		const execPath = host.execPath ?? process.execPath;
		const platform = host.platform ?? process.platform;
		const packaged = isPackagedHost(execPath, exists);
		let configError;
		try {
			readDesktopToolsConfig(this.options.profileDir);
		} catch (error) {
			configError = errorText(error);
		}
		const configured = this.options.electronExecutable;
		let electron;
		if (configured) electron = {
			kind: "configured",
			path: configured,
			exists: exists(configured)
		};
		else if (!packaged) electron = {
			kind: "dev",
			path: execPath,
			exists: true
		};
		else {
			const candidates = helperExecutableCandidates(host.env ?? process.env);
			const found = candidates.find((item) => exists(item));
			electron = found === void 0 ? {
				kind: "missing",
				candidates
			} : {
				kind: "found",
				path: found,
				exists: true
			};
		}
		const runtime = this.runtime;
		const shortcuts = await this.readShortcuts();
		let permissions;
		if (platform === "darwin" && runtime !== void 0 && this.statuses.get("floatingBall")?.phase === "active") try {
			const value = await runtime.command("permissions-status", {});
			if (typeof value === "object" && value !== null) {
				const record = value;
				permissions = {
					...typeof record.screen === "boolean" ? { screen: record.screen } : {},
					...typeof record.accessibility === "boolean" ? { accessibility: record.accessibility } : {}
				};
			}
		} catch {}
		const hostElectron = process.versions.electron;
		const helperElectron = runtime?.helperElectronVersion?.();
		const items = buildDiagnostics({
			platform,
			config: {
				path: join(this.options.profileDir, DESKTOP_TOOLS_CONFIG_FILE),
				...configError === void 0 ? {} : { error: configError }
			},
			electron,
			...hostElectron === void 0 ? {} : { hostElectron },
			...helperElectron === void 0 ? {} : { helperElectron },
			koffi: locateKoffiPlatform(),
			snapshot,
			...this.runtimeError === void 0 ? {} : { runtimeError: this.runtimeError },
			...shortcuts === void 0 ? {} : { shortcuts },
			...permissions === void 0 ? {} : { permissions }
		});
		return {
			generatedAt: (/* @__PURE__ */ new Date()).toISOString(),
			environment: {
				plugin: this.pluginVersion(),
				platform,
				arch: process.arch,
				packaged,
				...hostElectron === void 0 ? {} : { hostElectron },
				...helperElectron === void 0 ? {} : { helperElectron }
			},
			items
		};
	}
	/** @returns 截图录屏运行时的快捷键注册状态或读取失败原因；未运行时为 undefined。 */
	async readShortcuts() {
		const runtime = this.runtime;
		if (runtime === void 0 || this.statuses.get("capture")?.phase !== "active") return void 0;
		try {
			const value = await runtime.command("shortcuts-status", {});
			return isShortcutStatus(value) ? { status: value } : { error: "辅助进程返回的快捷键状态无效" };
		} catch (error) {
			return { error: errorText(error) };
		}
	}
	/** @returns 安装包 package.json 中的版本号；读取失败时为 unknown。 */
	pluginVersion() {
		try {
			const parsed = JSON.parse(readFileSync(join(this.options.root, "package.json"), "utf8"));
			if (typeof parsed === "object" && parsed !== null && typeof parsed.version === "string") return parsed.version;
		} catch {}
		return "unknown";
	}
	/** @param mode 截图、录屏或长截图。 */
	async openCapture(mode) {
		if (!(mode === "pins" || mode === "history" ? this.config.screenshot.enabled || this.config.recording.enabled : mode === "video" ? this.config.recording.enabled : this.config.screenshot.enabled)) throw new Error(mode === "video" ? "录屏功能未启用" : "截图功能未启用");
		if (this.statuses.get("capture")?.phase !== "active" || this.runtime === void 0) throw new Error("截图录屏功能尚未就绪");
		await this.runtime.command("capture-open", { mode });
	}
	/** @returns 当前系统权限状态。 @throws 悬浮球或辅助进程尚未运行时拒绝。 */
	async systemPermissions() {
		if (this.runtime === void 0 || this.statuses.get("floatingBall")?.phase !== "active") throw new Error("悬浮球功能尚未就绪");
		return this.runtime.command("permissions-status", {});
	}
	/** @param right 要打开的系统权限类别。 @returns 更新后的系统权限状态。 */
	async openSystemPermission(right) {
		if (this.runtime === void 0 || this.statuses.get("floatingBall")?.phase !== "active") throw new Error("悬浮球功能尚未就绪");
		return this.runtime.command("permission-open", { right });
	}
	/** @returns 当前自定义头像的 data URL，未设置时省略。 */
	avatar() {
		const dataUrl = readCustomOrbAvatarDataUrl(this.options.profileDir);
		if (dataUrl !== void 0) return { dataUrl };
		try {
			return { defaultDataUrl: `data:image/png;base64,${readFileSync(join(this.options.root, "assets", "deepseek-avatar-preview.png")).toString("base64")}` };
		} catch {
			return {};
		}
	}
	/** @param bytes 图片字节。 @param fileName 用户选择的文件名。 @returns 保存和 Helper 刷新状态。 */
	async setAvatar(bytes, fileName) {
		const result = installOrbAvatarFromBytes(this.options.profileDir, bytes, fileName);
		if (!result.ok) throw new Error(result.error === "too-large" ? "头像图片不能超过 2 MB" : "头像必须是有效的 GIF、PNG 或 WebP 图片");
		if (this.runtime === void 0 || this.statuses.get("floatingBall")?.phase !== "active") return {
			saved: true,
			applied: false
		};
		try {
			await this.runtime.command("avatar-refresh", {});
			return {
				saved: true,
				applied: true
			};
		} catch (error) {
			return {
				saved: true,
				applied: false,
				error: error instanceof Error ? error.message : String(error)
			};
		}
	}
	/** @returns 恢复内置头像后的 Helper 刷新状态。 */
	async restoreAvatar() {
		restoreOrbAvatar(this.options.profileDir);
		if (this.runtime === void 0 || this.statuses.get("floatingBall")?.phase !== "active") return {
			saved: true,
			applied: false
		};
		try {
			await this.runtime.command("avatar-refresh", {});
			return {
				saved: true,
				applied: true
			};
		} catch (error) {
			return {
				saved: true,
				applied: false,
				error: error instanceof Error ? error.message : String(error)
			};
		}
	}
	/** @returns 所有功能和辅助进程已停止。 */
	dispose() {
		this.closed = true;
		return this.exclusive(async () => {
			await this.stopCurrent();
			return this.snapshot();
		}).then(() => void 0);
	}
	exclusive(operation) {
		const result = this.queue.then(operation);
		this.queue = result.then(() => void 0, () => void 0);
		return result;
	}
	/**
	* 按配置差异更新：只启停开关发生变化的功能，仍在运行的功能就地重读配置，不关闭已打开的窗口。
	* 辅助进程未运行、状态异常或任一步失败时，回退为整体重建。
	*/
	async apply() {
		if (this.closed) throw new Error("桌面工具控制器已关闭");
		const runtime = this.runtime;
		const healthy = runtime !== void 0 && this.runtimeError === void 0 && FEATURE_ORDER.every((id) => this.statuses.get(id)?.phase !== "error" && this.statuses.get(id)?.phase !== "starting");
		const wanted = new Set(this.enabledFeatures());
		if (!healthy || wanted.size === 0) return this.reconcile();
		try {
			for (const id of [...FEATURE_ORDER].reverse()) {
				const release = this.releases.get(id);
				if (release === void 0 || wanted.has(id)) continue;
				await release();
				this.releases.delete(id);
				this.statuses.set(id, { phase: "disabled" });
			}
			if (this.releases.size > 0) await runtime.command("config-changed", {});
			for (const id of FEATURE_ORDER) {
				if (!wanted.has(id) || this.releases.has(id)) continue;
				this.statuses.set(id, { phase: "starting" });
				this.releases.set(id, await runtime.activate(this.descriptor(id)));
			}
			for (const id of this.releases.keys()) this.statuses.set(id, { phase: id === "selection" && !this.config.selection.enabled ? "disabled" : "active" });
			return this.snapshot();
		} catch (error) {
			this.options.ctx.logger.warn("桌面工具按需更新失败，改为整体重建: %s", errorText(error));
			return this.reconcile();
		}
	}
	async reconcile() {
		if (this.closed) throw new Error("桌面工具控制器已关闭");
		await this.stopCurrent();
		const enabled = this.enabledFeatures();
		if (enabled.length === 0) return this.snapshot();
		const runtime = this.options.createRuntime((error) => {
			this.runtimeFailed(error);
		});
		this.runtime = runtime;
		this.runtimeError = void 0;
		for (const id of enabled) {
			this.statuses.set(id, { phase: "starting" });
			try {
				const release = await runtime.activate(this.descriptor(id));
				this.releases.set(id, release);
				this.statuses.set(id, { phase: id === "selection" && !this.config.selection.enabled ? "disabled" : "active" });
			} catch (error) {
				const message = error instanceof Error ? error.message : String(error);
				this.statuses.set(id, {
					phase: "error",
					error: message
				});
				this.options.ctx.logger.error("桌面工具功能启动失败 (%s): %s", id, message);
			}
		}
		if (this.releases.size === 0) try {
			await runtime.dispose();
			if (this.runtime === runtime) this.runtime = void 0;
		} catch (error) {
			this.runtimeError = error instanceof Error ? error.message : String(error);
			this.options.ctx.logger.error("桌面工具辅助进程清理失败: %s", this.runtimeError);
		}
		return this.snapshot();
	}
	async stopCurrent() {
		const runtime = this.runtime;
		const failures = [];
		for (const id of [...FEATURE_ORDER].reverse()) {
			const release = this.releases.get(id);
			if (release === void 0) continue;
			try {
				await release();
				this.releases.delete(id);
				this.statuses.set(id, { phase: "disabled" });
			} catch (error) {
				const message = error instanceof Error ? error.message : String(error);
				this.statuses.set(id, {
					phase: "error",
					error: message
				});
				failures.push(error);
			}
		}
		if (failures.length > 0) throw new AggregateError(failures, "桌面工具停止失败，未启动新的辅助进程");
		if (runtime !== void 0) try {
			await runtime.dispose();
			if (this.runtime === runtime) this.runtime = void 0;
			this.runtimeError = void 0;
		} catch (error) {
			this.runtimeError = error instanceof Error ? error.message : String(error);
			throw new AggregateError([error], "桌面工具辅助进程清理失败，未启动新的辅助进程");
		}
		for (const id of FEATURE_ORDER) this.statuses.set(id, { phase: "disabled" });
	}
	enabledFeatures() {
		return FEATURE_ORDER.filter((id) => {
			if (id === "capture") return this.config.screenshot.enabled || this.config.recording.enabled;
			if (id === "selection") return this.config.selection.enabled || this.config.floatingBall.enabled;
			return this.config.floatingBall.enabled;
		});
	}
	descriptor(id) {
		const entry = id === "capture" ? "dist/capture.js" : id === "selection" ? "dist/selection.js" : "dist/floating.js";
		return {
			id: id === "capture" ? "dsh-capture" : id === "selection" ? "dsh-selection-toolbar" : "dsh-floating-ball",
			root: this.options.root,
			entry,
			assets: "assets"
		};
	}
	runtimeFailed(error) {
		if (this.runtime === void 0) return;
		for (const id of FEATURE_ORDER) if (this.statuses.get(id)?.phase === "active" || this.statuses.get(id)?.phase === "starting") this.statuses.set(id, {
			phase: "error",
			error: error.message
		});
	}
	isApplied(snapshot) {
		return FEATURE_ORDER.every((id) => {
			const expected = id === "capture" ? snapshot.config.screenshot.enabled || snapshot.config.recording.enabled : id === "selection" ? snapshot.config.selection.enabled : snapshot.config.floatingBall.enabled;
			return snapshot.features[id].phase === (expected ? "active" : "disabled");
		});
	}
};
/** 通过 Gateway 公开给设置客户端的方法。 */
const REMOTE_METHODS = [
	"snapshot",
	"widgetSnapshot",
	"installVision",
	"update",
	"restart",
	"openCapture",
	"diagnose",
	"clearHistory",
	"avatar",
	"setAvatar",
	"restoreAvatar",
	"systemPermissions",
	"openSystemPermission"
];
/**
* 按 TC39 标准装饰器语义为实例方法应用 Remote 标记。
* 打包器只会把装饰器语法降级为旧式 `(target, key, descriptor)` 调用，
* 而 typert-protocol 的 Remote 只接受标准 `(method, context)` 形式，因此不使用装饰器语法。
* @param instance 刚完成 super() 的服务实例。
* @param names 需要公开的公共实例方法名。
*/
function markRemoteMethods(instance, names) {
	const prototype = Object.getPrototypeOf(instance);
	for (const name of names) {
		const method = prototype[name];
		if (typeof method !== "function") throw new TypeError(`桌面工具 Remote 方法不存在: ${name}`);
		const initializers = [];
		Remote(method, {
			kind: "method",
			name,
			static: false,
			private: false,
			metadata: {},
			access: {
				has: (target) => name in target,
				get: (target) => target[name]
			},
			addInitializer: (initializer) => {
				initializers.push(initializer);
			}
		});
		for (const initializer of initializers) initializer.call(instance);
	}
}
/** 设置客户端使用的桌面工具 Remote 服务。 */
var DesktopToolsService = class extends TypertRemoteService {
	controller;
	widget;
	/** @param ctx Cordis Host。 @param controller 桌面工具控制器。 */
	constructor(ctx, controller, widget) {
		super(ctx, "desktopTools");
		this.controller = controller;
		this.widget = widget;
		markRemoteMethods(this, REMOTE_METHODS);
	}
	/** @returns 当前配置与实际运行状态。 */
	snapshot() {
		return this.controller.refreshedSnapshot();
	}
	/** @returns 当前会话状态、本机用量与账户余额。 */
	async widgetSnapshot(refresh) {
		if (!this.widget) throw new Error("任务与记账服务尚未就绪");
		return this.widget.snapshot(refresh === true);
	}
	/** @returns 安装或启用前置插件 dsh-vision-router 的结果。 */
	installVision() {
		return this.controller.installVision();
	}
	/** @param config 完整的新配置。 @returns 保存与应用结果。 */
	update(config) {
		return this.controller.update(config);
	}
	/** @returns 重新创建辅助进程后的状态。 */
	restart() {
		return this.controller.restart();
	}
	/** @returns 逐项诊断结果与运行环境摘要。 */
	diagnose() {
		return this.controller.diagnose();
	}
	/** @returns 清空截图历史的结果。 */
	clearHistory() {
		return this.controller.clearHistory();
	}
	/** @param mode 截图、录屏或长截图。 */
	async openCapture(mode) {
		await this.controller.openCapture(mode);
		return { opened: true };
	}
	/** @returns 当前自定义头像的 data URL，未设置时省略。 */
	avatar() {
		return this.controller.avatar();
	}
	/** @param bytes 图片内容。 @param fileName 用户选择的文件名。 */
	setAvatar(dataUrl, fileName) {
		const match = /^data:image\/(?:gif|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/u.exec(dataUrl);
		if (match === null || dataUrl.length > 28e5) throw new Error("头像图片数据无效或超过 2 MB");
		const encoded = match[1];
		if (encoded === void 0) throw new Error("头像图片数据无效");
		const bytes = Buffer.from(encoded, "base64");
		if (bytes.toString("base64") !== encoded) throw new Error("头像图片数据无效");
		return this.controller.setAvatar(bytes, fileName);
	}
	/** @returns 恢复头像后的持久化与 Helper 应用状态。 */
	restoreAvatar() {
		return this.controller.restoreAvatar();
	}
	/** @returns 系统权限状态。 */
	systemPermissions() {
		return this.controller.systemPermissions();
	}
	/** @param right 要打开的系统权限类别。 */
	openSystemPermission(right) {
		return this.controller.openSystemPermission(right);
	}
};
// source/apps/desktop/native-extension-runtime/host.ts
const RPC_PATHS = new Set([
	"workspace/create",
	"workspace/rename",
	"session/create",
	"session/projections",
	"session/selectModel",
	"session/rename",
	"session/prompt",
	"session/cancel",
	"session/list",
	"models/catalog",
	"session/modelCatalog",
	"$events/result"
].map((endpoint) => `/api/${endpoint}`));
const STREAM_ENDPOINTS = /* @__PURE__ */ new Set(["session/follow", "$events"]);
var NativeRequestError = class extends Error {
	code;
	constructor(code, message) {
		super(message);
		this.code = code;
	}
};
function isRecord(value) {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}
async function* emptyUplink() {}
function requestFailure(code, message) {
	throw new NativeRequestError(code, message);
}
/** 截图识别图片的 base64 上限，约对应 30 MB PNG。 */
const MAX_OCR_BASE64 = 4e7;
async function applyCommand(ctx, body, signal, widget) {
	if (!isRecord(body) || typeof body.command !== "string") requestFailure("native/command-invalid", "原生命令格式无效。");
	switch (body.command) {
		case "widget-snapshot": return Response.json({
			ok: true,
			value: await widget?.snapshot(false, false) ?? null
		});
		case "permission": return applyPermission(ctx, body);
		case "vision-status": return Response.json({
			ok: true,
			value: await captureVisionStatus(ctx)
		});
		case "vision-install": return Response.json({
			ok: true,
			value: await installCaptureVision(ctx)
		});
		case "vision-ocr": {
			const payload = isRecord(body.payload) ? body.payload : {};
			if (typeof payload.data !== "string" || payload.data.length > MAX_OCR_BASE64 || !/^[A-Za-z0-9+/]*={0,2}$/u.test(payload.data)) requestFailure("native/ocr-invalid", "待识别图片格式无效或过大。");
			const png = Buffer.from(payload.data, "base64");
			return Response.json({
				ok: true,
				value: await runCaptureOcr(ctx, png, payload.long === true, signal)
			});
		}
		default: requestFailure("native/command-invalid", "原生命令不受支持。");
	}
}
async function applyPermission(ctx, body) {
	if (!isRecord(body.payload)) requestFailure("native/command-invalid", "原生权限命令格式无效。");
	const { preset, sessionId } = body.payload;
	if (preset !== "read-only" && preset !== "workspace-write" && preset !== "danger-full-access" || typeof sessionId !== "string" || sessionId === "") requestFailure("native/permission-invalid", "请选择有效权限和已创建的悬浮球会话。");
	const presets = ctx.get("permissionPresets");
	const sessions = ctx.get("sessions");
	if (presets === void 0 || sessions === void 0) requestFailure("native/permission-unavailable", "当前 DSH 未启用会话权限服务。");
	const session = sessions.get(SessionId(sessionId));
	if (session === void 0) requestFailure("native/session-unavailable", "目标会话已关闭，请重新创建悬浮球会话。");
	await presets.set(session, preset);
	return Response.json({ ok: true });
}
/**
* 创建使用官方 Connection 和 Gateway 服务的原生请求桥。
* @param ctx - 已挂载 Connection、Gateway 的 Host 上下文。
* @param send - 将响应发送到本桥所属原生进程的同步发送器。
* @returns 拥有请求取消和停用清理的桥接器。
*/
function createNativeHostBridge(ctx, send, widget) {
	const requests = /* @__PURE__ */ new Map();
	const rpc = ctx.connection.createSharedFetchHandler("/api");
	let disposed = false;
	function chunk(id, data) {
		send({
			type: "dsh-native-chunk",
			id,
			data: (typeof data === "string" ? Buffer.from(data) : Buffer.from(data)).toString("base64")
		});
	}
	async function respond(id, response, signal) {
		signal.throwIfAborted();
		send({
			type: "dsh-native-response",
			id,
			status: response.status,
			headers: { "content-type": response.headers.get("content-type") ?? "application/octet-stream" }
		});
		if (response.body !== null) for await (const value of response.body) {
			signal.throwIfAborted();
			chunk(id, value);
		}
		signal.throwIfAborted();
		send({
			type: "dsh-native-end",
			id
		});
	}
	async function run(id, path, body, control) {
		const peer = ctx.connection.browserPeer;
		const signal = AbortSignal.any([control.signal, peer.signal]);
		try {
			signal.throwIfAborted();
			if (path === "/.dsh/remote-stream") {
				const parsed = JSON.parse(body);
				if (!isRecord(parsed) || typeof parsed.endpoint !== "string" || !STREAM_ENDPOINTS.has(parsed.endpoint) || !Object.hasOwn(parsed, "payload")) requestFailure("native/stream-invalid", "原生插件请求了未支持的会话流。");
				const stream = await ctx.typertGateway.wireStream.open(parsed.endpoint, parsed.payload, emptyUplink(), peer, signal);
				signal.throwIfAborted();
				send({
					type: "dsh-native-response",
					id,
					status: 200,
					headers: { "content-type": "application/x-ndjson" }
				});
				for await (const value of stream) {
					signal.throwIfAborted();
					chunk(id, `${JSON.stringify(value)}\n`);
				}
				signal.throwIfAborted();
				send({
					type: "dsh-native-end",
					id
				});
			} else if (path === "/.dsh/native-command") await respond(id, await applyCommand(ctx, JSON.parse(body), signal, widget), signal);
			else if (RPC_PATHS.has(path)) await respond(id, await rpc.fetch(new Request(`http://dsh-native.local${path}`, {
				method: "POST",
				headers: { "content-type": "application/json" },
				body,
				signal
			}), peer), signal);
			else requestFailure("native/path-unsupported", "原生插件请求了未支持的 Host 接口。");
		} catch (error) {
			if (control.signal.aborted || disposed) return;
			const failure = peer.signal.aborted ? {
				code: "native/host-disconnected",
				message: "DSH 会话服务已断开，请重新启用原生插件。"
			} : error instanceof NativeRequestError ? error : ctx.typertGateway.wireStream.failure(error);
			send({
				type: "dsh-native-error",
				id,
				error: {
					code: failure.code,
					message: failure.message
				}
			});
		} finally {
			if (requests.get(id) === control) requests.delete(id);
		}
	}
	return {
		handle(message) {
			if (!isRecord(message) || message.type !== "dsh-native-request" && message.type !== "dsh-native-cancel") return false;
			if (typeof message.id !== "string" || message.id === "") return true;
			const id = message.id;
			if (message.type === "dsh-native-cancel") {
				requests.get(id)?.abort();
				return true;
			}
			if (disposed || typeof message.path !== "string" || typeof message.body !== "string" || requests.has(id)) {
				send({
					type: "dsh-native-error",
					id,
					error: {
						code: "native/request-invalid",
						message: "原生请求已关闭、格式无效或标识重复。"
					}
				});
				return true;
			}
			const control = new AbortController();
			requests.set(id, control);
			run(id, message.path, message.body, control);
			return true;
		},
		dispose() {
			if (disposed) return;
			disposed = true;
			for (const control of requests.values()) control.abort();
			requests.clear();
		}
	};
}
// source/apps/desktop/src/dsh-locale.ts
/** 从 DSH 设置服务的描述中取出界面语言偏好（不依赖 electron，便于单测）。 */
/** 语言 id：如 zh、en、ja，或带地区的 zh-CN。 */
const LOCALE_ID = /^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})?$/u;
/**
* @param descriptors `settings.describe()` 的返回值。
* @returns `ns === 'locale'` 项中的 `value.preference`；未设置、格式不对或结构不符时返回 null（表示跟随系统语言）。
*/
function dshLocalePreference(descriptors) {
	if (!Array.isArray(descriptors)) return null;
	for (const item of descriptors) {
		if (typeof item !== "object" || item === null) continue;
		const record = item;
		if (record.ns !== "locale") continue;
		const value = record.value;
		const preference = typeof value === "object" && value !== null ? value.preference : void 0;
		return typeof preference === "string" && LOCALE_ID.test(preference) ? preference : null;
	}
	return null;
}
// source/apps/desktop/native-extension-runtime/widget-monitor.ts
/** Host 持有会话事件和记账数据，原生窗口只能读取脱敏快照。 */
const emptyTotal = () => ({
	input: 0,
	cacheRead: 0,
	cacheWrite: 0,
	output: 0,
	cost: 0,
	unpriced: 0
});
const record = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
const tokens = (value) => typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : 0;
function dayKey(now) {
	const date = new Date(now);
	return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
/** 零余额和赠金钱包同样有效；不同币种绝不相加。 */
function accountWallets(value) {
	if (!record(value) || value.status !== "ready") return [];
	const wallets = /* @__PURE__ */ new Map();
	for (const item of [...Array.isArray(value.value) ? value.value : [], ...Array.isArray(value.bonusWallets) ? value.bonusWallets : []]) {
		if (!record(item) || typeof item.currency !== "string" || !item.currency) continue;
		const amount = typeof item.balance === "string" && item.balance.trim() !== "" ? Number(item.balance) : item.balance;
		if (typeof amount !== "number" || !Number.isFinite(amount)) continue;
		wallets.set(item.currency, (wallets.get(item.currency) ?? 0) + amount);
	}
	return [...wallets].map(([currency, balance]) => ({
		currency,
		balance
	}));
}
var DesktopWidgetMonitor = class {
	ctx;
	config;
	now;
	fetcher;
	ledger = {
		version: 1,
		days: {},
		sequences: {}
	};
	tasks = /* @__PURE__ */ new Map();
	questions = /* @__PURE__ */ new Map();
	approvals = /* @__PURE__ */ new Map();
	revision = 0;
	storageError = false;
	balance = { state: "unavailable" };
	balanceChecked;
	balanceFlight;
	closed = false;
	releases = [];
	path;
	abort = new AbortController();
	constructor(ctx, profile, config, now = Date.now, fetcher = fetch) {
		this.ctx = ctx;
		this.config = config;
		this.now = now;
		this.fetcher = fetcher;
		this.path = join(profile, "desktop-tools", "usage.json");
		if (existsSync(this.path)) try {
			const value = JSON.parse(readFileSync(this.path, "utf8"));
			if (!record(value) || value.version !== 1 || !record(value.days) || !record(value.sequences)) throw new Error("账本格式无效");
			for (const [day, total] of Object.entries(value.days)) if (!/^\d{4}-\d{2}-\d{2}$/u.test(day) || !record(total) || Object.keys(emptyTotal()).some((key) => typeof total[key] !== "number" || !Number.isFinite(total[key]) || total[key] < 0)) throw new Error("账本格式无效");
			if (Object.values(value.sequences).some((seq) => typeof seq !== "number" || !Number.isSafeInteger(seq) || seq < 0)) throw new Error("账本序号无效");
			this.ledger = value;
		} catch {
			this.storageError = true;
		}
		this.releases.push(ctx.on("session/event", (session, event) => {
			try {
				this.accept(session, event);
			} catch {
				this.storageError = true;
			}
		}));
		this.releases.push(ctx.on("session/disposed", (session) => {
			if (typeof session?.id === "string") {
				const task = this.tasks.get(session.id);
				if (task?.state === "running" || task?.state === "waiting") this.tasks.delete(session.id);
				this.questions.delete(session.id);
				this.approvals.delete(session.id);
			}
		}));
	}
	/** 只消费新追加事件，持久化序号防止重放重复记账。 */
	accept(session, event) {
		if (this.closed || !record(session) || typeof session.id !== "string" || !record(event) || !record(event.data) || typeof event.seq !== "number" || !Number.isSafeInteger(event.seq) || event.seq < 0) return;
		const id = session.id, seq = event.seq, data = event.data;
		const sequenceKey = `session:${id}`;
		if (seq <= (this.ledger.sequences[sequenceKey] ?? -1)) return;
		this.ledger.sequences[sequenceKey] = seq;
		const previous = this.tasks.get(id);
		const title = event.type === "session/title" && typeof data.title === "string" ? data.title.slice(0, 120) : previous?.title ?? (typeof session.title === "string" ? session.title.slice(0, 120) : id.slice(0, 12));
		let state = previous?.state;
		if (event.type === "turn/start") {
			state = "running";
			this.questions.delete(id);
			this.approvals.delete(id);
		}
		if (event.type === "approval/asked" && typeof data.id === "string") {
			const pending = this.approvals.get(id) ?? /* @__PURE__ */ new Set();
			pending.add(data.id);
			this.approvals.set(id, pending);
			state = "waiting";
		}
		if (event.type === "approval/decided" && typeof data.id === "string") this.approvals.get(id)?.delete(data.id);
		if (event.type === "tool/call" && (data.name === "ask_user_question" || data.toolName === "ask_user_question")) {
			const pending = this.questions.get(id) ?? /* @__PURE__ */ new Set();
			pending.add(typeof data.callId === "string" ? data.callId : "");
			this.questions.set(id, pending);
			state = "waiting";
		}
		if (event.type === "tool/result" && record(data.message)) {
			const callId = data.message.toolCallId ?? data.message.callId;
			if (typeof callId === "string") this.questions.get(id)?.delete(callId);
		}
		if (state === "running" || state === "waiting") state = this.questions.get(id)?.size || this.approvals.get(id)?.size ? "waiting" : "running";
		if (event.type === "turn/end") {
			state = previous && (previous.state === "running" || previous.state === "waiting") ? (record(data.reason) ? data.reason.kind : data.reason) === "error" ? "failed" : "completed" : void 0;
			this.questions.delete(id);
			this.approvals.delete(id);
		}
		if (state !== void 0 && (state !== previous?.state || title !== previous?.title)) {
			this.tasks.set(id, {
				sessionId: id,
				title,
				state,
				updatedAt: this.now(),
				revision: ++this.revision,
				turn: typeof data.turn === "number" ? data.turn : previous?.turn ?? -1
			});
			const finished = [...this.tasks.values()].filter((task) => task.state === "completed" || task.state === "failed").sort((a, b) => b.updatedAt - a.updatedAt);
			for (const task of finished.slice(20)) this.tasks.delete(task.sessionId);
		}
		if (event.type === "assistant/message" && !this.storageError && this.config().accounting.enabled && record(data.usage)) {
			const input = tokens(data.usage.inputTokens), cacheRead = tokens(data.usage.cacheReadTokens), output = tokens(data.usage.outputTokens);
			const cacheWrite = tokens(data.usage.cacheWriteTokens);
			const source = record(data.message) && record(data.message.source) ? data.message.source : {};
			const rate = this.config().accounting.rates.find((item) => item.model === source.model && item.provider === source.provider);
			const cost = rate ? (input * rate.input + cacheRead * rate.cacheRead + cacheWrite * (rate.cacheWrite ?? 0) + output * rate.output) / 1e6 : 0;
			const key = dayKey(this.now()), before = this.ledger.days[key] ?? emptyTotal();
			this.ledger.days[key] = {
				input: before.input + input,
				cacheRead: before.cacheRead + cacheRead,
				cacheWrite: before.cacheWrite + cacheWrite,
				output: before.output + output,
				cost: before.cost + cost,
				unpriced: before.unpriced + (rate ? rate.cacheWrite === void 0 ? cacheWrite : 0 : input + cacheRead + cacheWrite + output)
			};
			this.save();
		} else if (event.type === "turn/end") this.save();
	}
	save() {
		if (this.storageError) return;
		try {
			mkdirSync(dirname(this.path), { recursive: true });
			const temporary = `${this.path}.${process.pid}.tmp`;
			writeFileSync(temporary, JSON.stringify(this.ledger), "utf8");
			renameSync(temporary, this.path);
		} catch {
			this.storageError = true;
		}
	}
	/** 可选账户服务没有 AbortSignal 参数，用有界等待避免挂住刷新。 */
	async bounded(pending) {
		const signal = AbortSignal.any([this.abort.signal, AbortSignal.timeout(1e4)]);
		let rejectWait = () => {};
		try {
			return await Promise.race([pending, new Promise((_, reject) => {
				rejectWait = () => {
					reject(/* @__PURE__ */ new Error("余额查询已取消或超时"));
				};
				if (signal.aborted) rejectWait();
				else signal.addEventListener("abort", rejectWait, { once: true });
			})]);
		} finally {
			signal.removeEventListener("abort", rejectWait);
		}
	}
	async refreshBalance() {
		let failed = false;
		try {
			const credentials = this.ctx.get("credentials");
			const credential = credentials ? await this.bounded(credentials.resolve("DEEPSEEK_API_KEY")) : void 0;
			if (credential?.value) {
				const response = await this.fetcher("https://api.deepseek.com/user/balance", {
					headers: { Authorization: `Bearer ${credential.value}` },
					signal: AbortSignal.any([this.abort.signal, AbortSignal.timeout(8e3)])
				});
				if (!response.ok) throw new Error("余额请求失败");
				const body = await response.json();
				const wallets = record(body) && Array.isArray(body.balance_infos) ? body.balance_infos.flatMap((item) => {
					if (!record(item) || typeof item.currency !== "string" || !["number", "string"].includes(typeof item.total_balance) || item.total_balance === "") return [];
					const balance = Number(item.total_balance);
					return Number.isFinite(balance) ? [{
						currency: item.currency,
						balance
					}] : [];
				}) : [];
				if (!wallets.length) throw new Error("余额格式无效");
				this.balance = {
					state: "ready",
					source: "api",
					wallets,
					updatedAt: this.now()
				};
				return;
			}
		} catch {
			failed = true;
		}
		try {
			const account = this.ctx.get("deepseekAccount");
			const wallets = accountWallets(account ? await this.bounded(account.getBalance({
				version: process.env.DSH_CLIENT_VERSION || process.env.DSH_VERSION || "unknown",
				locale: "zh_CN",
				timezoneOffsetSeconds: -(/* @__PURE__ */ new Date()).getTimezoneOffset() * 60
			})) : void 0);
			this.balance = wallets.length ? {
				state: "ready",
				source: "account",
				wallets,
				updatedAt: this.now()
			} : { state: failed ? "error" : "unavailable" };
		} catch {
			this.balance = { state: "error" };
		}
	}
	async snapshot(force = false, waitBalance = true) {
		if (!this.closed && this.config().accounting.enabled && (force || this.balanceChecked === void 0 || this.now() - this.balanceChecked >= 6e4)) {
			this.balanceFlight ??= this.refreshBalance().finally(() => {
				this.balanceChecked = this.now();
				this.balanceFlight = void 0;
			});
			if (waitBalance) await this.balanceFlight;
		}
		const total = emptyTotal();
		const days = Object.entries(this.ledger.days).sort(([a], [b]) => b.localeCompare(a)).map(([day, value]) => ({
			day,
			...value
		}));
		for (const day of days) for (const key of Object.keys(total)) total[key] += day[key];
		const today = this.ledger.days[dayKey(this.now())] ?? emptyTotal();
		const budget = this.config().accounting.dailyBudget;
		return {
			tasks: [...this.tasks.values()].sort((a, b) => b.updatedAt - a.updatedAt),
			today,
			total,
			days: days.slice(0, 30),
			balance: this.config().accounting.enabled ? this.balance : { state: "unavailable" },
			budgetExceeded: this.config().accounting.enabled && budget > 0 && today.cost >= budget,
			storageError: this.storageError
		};
	}
	dispose() {
		this.closed = true;
		this.abort.abort();
		for (const release of this.releases) release();
		this.save();
	}
};
// source/apps/desktop/native-extension-runtime/index.ts
/** 官方 DSH 通过可注入服务管理独立原生插件，不依赖桌面扩展 API。 */
/** 原生插件共用的 Electron 进程；每个插件独立等待激活和释放回执。 */
var NativeRuntime = class {
	ctx;
	config;
	onFailure;
	onDisableFeature;
	localePreference;
	child;
	started;
	closed = false;
	failure;
	waiting = /* @__PURE__ */ new Map();
	bridge;
	exit;
	stopping;
	disposing;
	helperElectron;
	/** @param ctx 官方服务与当前配置目录。 @param config 进程等待时限与可执行文件覆盖。 */
	constructor(ctx, config, onFailure, onDisableFeature, localePreference, widget) {
		this.ctx = ctx;
		this.config = config;
		this.onFailure = onFailure;
		this.onDisableFeature = onDisableFeature;
		this.localePreference = localePreference;
		this.bridge = createNativeHostBridge(ctx, (message) => this.send(message), widget);
	}
	/** @param descriptor 安装包拥有的入口和资源。 @returns 仅释放本插件的操作。 */
	async activate(descriptor) {
		await this.start();
		await this.operation("activate", descriptor);
		let released;
		return () => {
			released ??= this.operation("deactivate", descriptor);
			return released;
		};
	}
	/** @returns 辅助进程实际运行的 Electron 版本；尚未启动或未上报时为 undefined。 */
	helperElectronVersion() {
		return this.helperElectron;
	}
	/** @param command 辅助进程命令。 @param input 已校验参数。 */
	async command(command, input) {
		await this.start();
		const requestId = randomUUID();
		let timer;
		try {
			return await new Promise((resolveCommand, reject) => {
				this.waiting.set(requestId, {
					resolve: resolveCommand,
					reject
				});
				timer = setTimeout(() => {
					reject(/* @__PURE__ */ new Error(`桌面工具命令超时: ${command}`));
				}, this.config.operationTimeoutMs);
				this.send({
					type: "desktop-tools-command",
					requestId,
					command,
					input
				});
			});
		} finally {
			clearTimeout(timer);
			this.waiting.delete(requestId);
		}
	}
	send(message) {
		const child = this.child;
		if (!child?.connected) {
			this.failed(/* @__PURE__ */ new Error("Native desktop helper is unavailable"));
			return;
		}
		try {
			child.send(message, (error) => {
				if (error) this.failed(error);
			});
		} catch (error) {
			this.failed(error instanceof Error ? error : new Error(String(error)));
		}
	}
	failed(error) {
		if (this.failure !== void 0) return;
		this.failure = error;
		this.bridge.dispose();
		for (const pending of this.waiting.values()) pending.reject(error);
		this.waiting.clear();
		this.ctx.logger.error("DSH native desktop helper failed: %s", error.message);
		this.onFailure?.(error);
		this.stopChild().catch((stopError) => {
			this.ctx.logger.error("Native desktop helper shutdown failed: %s", String(stopError));
		});
	}
	start() {
		if (this.closed) return Promise.reject(/* @__PURE__ */ new Error("Native desktop runtime is closed"));
		if (this.failure !== void 0) return Promise.reject(this.failure);
		this.started ??= this.launch();
		return this.started;
	}
	async launch() {
		if (this.config.electronExecutable === void 0 && process.versions.electron === void 0) throw new Error("桌面工具仅支持在 DSH Desktop 中启动");
		const executable = resolveHelperExecutable(this.config.electronExecutable, process.execPath, process.env);
		this.ctx.logger.info("桌面工具辅助进程使用：%s", executable);
		if (this.closed) throw new Error("Native desktop runtime was disabled before launch");
		const environment = Object.fromEntries(Object.entries(process.env).filter(([key, value]) => value !== void 0 && !/KEY|SECRET|TOKEN|PASSWORD|ELECTRON_RUN_AS_NODE|NODE_OPTIONS|NODE_PATH/iu.test(key)));
		const preference = await this.localePreference?.().catch(() => null) ?? null;
		if (this.closed) throw new Error("Native desktop runtime was disabled before launch");
		const args = [join(dirname(fileURLToPath(import.meta.url)), "helper.js"), `--dsh-profile=${resolve(this.ctx.profileContext.dir)}`];
		if (preference !== null) args.push(`--dsh-locale=${preference}`);
		const child = spawn(executable, args, {
			stdio: [
				"ignore",
				"pipe",
				"pipe",
				"ipc"
			],
			windowsHide: true,
			env: environment
		});
		this.child = child;
		this.exit = new Promise((resolveExit) => {
			child.once("close", () => {
				resolveExit();
			});
		});
		child.stdout?.on("data", (chunk) => {
			this.ctx.logger.info("Native desktop: %s", String(chunk).trim());
		});
		child.stderr?.on("data", (chunk) => {
			this.ctx.logger.warn("Native desktop: %s", String(chunk).trim());
		});
		child.once("error", (error) => {
			this.failed(error);
		});
		child.once("disconnect", () => {
			if (!this.closed) this.failed(/* @__PURE__ */ new Error("Native desktop helper IPC disconnected"));
		});
		child.once("close", (code, signal) => {
			this.bridge.dispose();
			const error = /* @__PURE__ */ new Error(`Native desktop helper exited (${code ?? signal})`);
			if (!this.closed) this.failed(error);
			else for (const pending of this.waiting.values()) pending.reject(error);
			this.waiting.clear();
			this.child = void 0;
		});
		let clearReady = () => {};
		const ready = new Promise((resolveReady, reject) => {
			const timer = setTimeout(() => {
				reject(/* @__PURE__ */ new Error("Native desktop helper startup timed out"));
			}, this.config.startTimeoutMs);
			const exited = () => {
				reject(/* @__PURE__ */ new Error("Native desktop helper exited during startup"));
			};
			child.once("close", exited);
			child.once("error", reject);
			const receive = (input) => {
				if (typeof input === "object" && input !== null && "type" in input && input.type === "dsh-native-ready") {
					if ("electron" in input && typeof input.electron === "string") this.helperElectron = input.electron;
					resolveReady();
				}
			};
			child.on("message", receive);
			clearReady = () => {
				clearTimeout(timer);
				child.off("message", receive);
				child.off("close", exited);
				child.off("error", reject);
			};
			this.waiting.set("startup", {
				resolve: resolveReady,
				reject
			});
		});
		child.on("message", (message) => {
			if (this.bridge.handle(message)) return;
			if (typeof message !== "object" || message === null || !("type" in message)) return;
			if (message.type === "desktop-tools-disable-feature" && "feature" in message && (message.feature === "selection" || message.feature === "floatingBall" || message.feature === "capture")) {
				this.onDisableFeature?.(message.feature);
				return;
			}
			if (message.type === "desktop-tools-command-result" && "requestId" in message && typeof message.requestId === "string") {
				const pending = this.waiting.get(message.requestId);
				if (!pending) return;
				if ("ok" in message && message.ok === true) pending.resolve("value" in message ? message.value : void 0);
				else pending.reject(new Error("error" in message && typeof message.error === "string" ? message.error : "桌面工具命令失败"));
				return;
			}
			if (message.type === "desktop-extension-result" && "requestId" in message && typeof message.requestId === "string") {
				const pending = this.waiting.get(message.requestId);
				if (!pending || !("id" in message) || message.id !== pending.pluginId) return;
				if ("ok" in message && message.ok === true) pending.resolve();
				else {
					const error = new Error("error" in message && typeof message.error === "string" ? message.error : "Native plugin operation failed");
					if (pending.action === "deactivate") this.failed(error);
					else pending.reject(error);
				}
			}
		});
		try {
			await ready;
		} catch (error) {
			if (!this.closed) this.failed(error instanceof Error ? error : new Error(String(error)));
			await this.stopChild();
			throw error;
		} finally {
			clearReady();
			this.waiting.delete("startup");
		}
	}
	async operation(action, descriptor) {
		if (this.closed || this.failure !== void 0) {
			if (action === "deactivate") {
				await this.stopChild();
				return;
			}
			throw this.failure ?? /* @__PURE__ */ new Error("Native desktop runtime is closed");
		}
		const requestId = randomUUID();
		let timer;
		try {
			await new Promise((resolveOperation, reject) => {
				this.waiting.set(requestId, {
					pluginId: descriptor.id,
					action,
					resolve: resolveOperation,
					reject
				});
				timer = setTimeout(() => {
					this.failed(/* @__PURE__ */ new Error(`Native plugin ${action} timed out: ${descriptor.id}`));
				}, this.config.operationTimeoutMs);
				this.send({
					type: "desktop-extension",
					apiVersion: 1,
					action,
					requestId,
					...descriptor
				});
			});
		} finally {
			clearTimeout(timer);
			this.waiting.delete(requestId);
		}
	}
	/** @returns 原生窗口、录制写盘与辅助进程全部停止。 */
	dispose() {
		this.disposing ??= this.disposeRuntime();
		return this.disposing;
	}
	async disposeRuntime() {
		this.closed = true;
		this.bridge.dispose();
		for (const pending of this.waiting.values()) pending.reject(/* @__PURE__ */ new Error("Native desktop runtime was disabled"));
		this.waiting.clear();
		await this.stopChild();
		await this.started?.catch((error) => {});
	}
	stopChild() {
		const child = this.child;
		const exited = this.exit;
		if (child === void 0 || exited === void 0) return Promise.resolve();
		this.stopping ??= (async () => {
			if (child.connected) try {
				child.send({ type: "dsh-native-stop" }, (error) => {
					if (error) this.ctx.logger.warn("Native desktop helper stop message failed: %s", error.message);
				});
			} catch (error) {
				this.ctx.logger.warn("Native desktop helper stop message failed: %s", String(error));
				child.kill("SIGKILL");
			}
			else child.kill("SIGKILL");
			if (await this.waitForExit(exited)) return;
			child.kill("SIGKILL");
			if (!await this.waitForExit(exited)) throw new Error("Native desktop helper did not exit after forced termination");
		})();
		return this.stopping;
	}
	async waitForExit(exited) {
		let timer;
		try {
			return await Promise.race([exited.then(() => true), new Promise((resolveWait) => {
				timer = setTimeout(() => {
					resolveWait(false);
				}, this.config.stopTimeoutMs);
			})]);
		} finally {
			clearTimeout(timer);
		}
	}
};
/** 官方插件管理器加载的桌面工具套件。 */
const name = "dsh-desktop-tools";
/** 必需服务均由官方 DSH 提供；缺失时由 Cordis 报告。 */
const inject = [
	"profileContext",
	"connection",
	"typertGateway"
];
/** 可执行文件与等待时限可在插件设置中覆盖。 */
const Config = z.object({
	electronExecutable: z.string(),
	startTimeoutMs: z.natural().min(1).default(3e4),
	operationTimeoutMs: z.natural().min(1).default(3e4),
	stopTimeoutMs: z.natural().min(1).default(5e3)
});
/** @param ctx 官方注入的服务。 @param config 已校验的运行配置。 */
function apply(ctx, config) {
	const widget = new DesktopWidgetMonitor(ctx, ctx.profileContext.dir, () => readDesktopToolsConfig(ctx.profileContext.dir));
	ctx.effect(() => () => widget.dispose());
	const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
	const readLocale = async () => {
		const settings = ctx.get("settings");
		if (settings === void 0 || typeof settings.describe !== "function") return null;
		return dshLocalePreference(await settings.describe());
	};
	const controller = new DesktopToolsController({
		ctx,
		profileDir: ctx.profileContext.dir,
		root,
		electronExecutable: config.electronExecutable,
		createRuntime: (onFailure) => new NativeRuntime(ctx, config, onFailure, (feature) => {
			controller.disableFeature(feature).catch((error) => {
				ctx.logger.error("桌面工具停用失败: %s", error instanceof Error ? error.message : String(error));
			});
		}, readLocale, widget)
	});
	let lastLocale;
	ctx.on("settings/document-updated", (ns) => {
		if (ns !== "locale") return;
		readLocale().then((preference) => {
			if (preference === lastLocale) return;
			lastLocale = preference;
			return controller.localeChanged(preference);
		}).catch((error) => {
			ctx.logger.warn("桌面工具语言同步失败: %s", error instanceof Error ? error.message : String(error));
		});
	});
	new DesktopToolsService(ctx, controller, widget);
	ctx.effect(() => {
		controller.start().catch((error) => {
			ctx.logger.error("桌面工具后台启动失败: %s", error instanceof Error ? error.message : String(error));
		});
		return () => controller.dispose();
	});
}
export { Config, NativeRuntime, apply, inject, name };
