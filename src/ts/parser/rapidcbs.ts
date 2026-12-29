import {
	initPanpkaRcbs,
	type RCBSArgs,
	type RCBSHost,
	rcbsChatParser,
} from "@panpka/rapidcbs";
import wasmUrl from "@panpka/rapidcbs/rcbs.wasm?url";
import { get } from "svelte/store";
import { getModelInfo } from "../model/modellist";
import { LLMFlags, LLMFormat } from "../model/types";
import { getModuleLorebooks, getModules, type RisuModule } from "../process/modules";
import { getCachedFullAssetManifest } from "../storage/assetManifestCache";
import {
	appVer,
	type Chat,
	type Database,
	type character,
	type loreBook,
	type Message,
} from "../storage/database.svelte";
import {
	CurrentTriggerIdStore,
	DBState,
	selectedCharID,
} from "../stores.svelte";
import { getPersonaPrompt, getUserName } from "../util";
import {
	getChatVarOf,
	getDefaultChatVar,
	getGlobalChatVar,
	setChatVarOf,
} from "./chatVar.svelte";
import type { risuChatParser } from "./parser.svelte";

type ParserArg = Parameters<typeof risuChatParser>[1];
type TextKey = Parameters<RCBSHost<unknown>["getText"]>[0];
type BoolKey = Parameters<RCBSHost<unknown>["getBool"]>[0];
type ListKey = Parameters<RCBSHost<unknown>["getListItem"]>[0];
type SerializedListKey =
	| "messages"
	| "charLorebooks"
	| "chatLorebooks"
	| "moduleLorebooks";

interface RenderArgs
	extends RCBSArgs,
		Pick<
			ParserArg,
			"chatID" | "chara" | "consistantChar" | "cbsConditions" | "role"
		> {
	db: Database;
	modelInfo?: ReturnType<typeof getModelInfo>;
	pendingVars: Map<string, string | undefined>;
	lists: Partial<Record<ListKey, readonly unknown[] | undefined>>;
	// Per-render lazy caches scoped strictly to one synchronous rcbsChatParser call.
	selectedCharIndex?: number;
	selectedChar?: character | null;
	selectedChat?: Chat | null;
	liveChar?: character | null;
	liveChat?: Chat | null;
	argChar?: character | null;
	charAssets?: readonly (readonly string[])[] | null;
	messages?: readonly Message[] | null;
	texts: Partial<Record<TextKey, string | undefined>>;
	bools: Partial<Record<BoolKey, boolean>>;
	globalVars?: Map<string, string>;
	modulesByNamespace?: Map<string, RisuModule>;
	moduleAssets?: Map<string, readonly (readonly string[])[] | undefined>;
	serializedLists?: Partial<Record<SerializedListKey, (string | undefined)[]>>;
}

const selectedIndex = (args: RenderArgs): number =>
	(args.selectedCharIndex ??= get(selectedCharID));

const selected = (args: RenderArgs): character | undefined => {
	if (args.selectedChar === undefined) {
		args.selectedChar = args.db.characters?.[selectedIndex(args)] ?? null;
	}
	return args.selectedChar ?? undefined;
};

const selectedChat = (args: RenderArgs): Chat | undefined => {
	if (args.selectedChat === undefined) {
		const char = selected(args);
		args.selectedChat = char?.chats?.[char.chatPage] ?? null;
	}
	return args.selectedChat ?? undefined;
};

const selectedMessages = (args: RenderArgs): readonly Message[] | undefined => {
	if (args.messages === undefined) {
		args.messages = selectedChat(args)?.message ?? null;
	}
	return args.messages ?? undefined;
};

const liveChar = (args: RenderArgs): character | undefined => {
	if (args.liveChar === undefined) {
		args.liveChar =
			args.db === DBState.db
				? (selected(args) ?? null)
				: (DBState.db.characters?.[selectedIndex(args)] ?? null);
	}
	return args.liveChar ?? undefined;
};

const liveChat = (args: RenderArgs): Chat | undefined => {
	if (args.liveChat === undefined) {
		if (args.db === DBState.db) {
			args.liveChat = selectedChat(args) ?? null;
		} else {
			const char = liveChar(args);
			args.liveChat = char?.chats?.[char.chatPage] ?? null;
		}
	}
	return args.liveChat ?? undefined;
};

const argCharacter = (args: RenderArgs): character | undefined => {
	if (args.argChar === undefined) {
		args.argChar =
			args.chara && typeof args.chara !== "string"
				? args.chara
				: (selected(args) ?? null);
	}
	return args.argChar ?? undefined;
};

const characterText = (
	args: RenderArgs,
	field: "personality" | "desc" | "scenario" | "exampleMessage",
) => {
	const char = argCharacter(args);
	// Missing fields on older cards are blank. Without a card, leave the tag unresolved.
	return char ? char[field] ?? "" : undefined;
};
const model = (args: RenderArgs) =>
	(args.modelInfo ??= getModelInfo(args.db.aiModel));
const findModule = (name: string, args: RenderArgs) => {
	let byNamespace = args.modulesByNamespace;
	if (!byNamespace) {
		byNamespace = new Map();
		for (const module of getModules()) {
			if (module.namespace !== undefined && !byNamespace.has(module.namespace)) {
				byNamespace.set(module.namespace, module);
			}
		}
		args.modulesByNamespace = byNamespace;
	}
	return byNamespace.get(name);
};
const moduleAssets = (name: string, args: RenderArgs) => {
	const cache = (args.moduleAssets ??= new Map());
	if (cache.has(name)) return cache.get(name);
	const module = findModule(name, args);
	const assets =
		module?.assets ?? getCachedFullAssetManifest(module?.assetManifest?.id);
	cache.set(name, assets);
	return assets;
};
const characterAssets = (args: RenderArgs) => {
	if (args.charAssets === undefined) {
		const char = selected(args);
		args.charAssets =
			char?.additionalAssets ??
			getCachedFullAssetManifest(char?.additionalAssetManifest?.id) ??
			null;
	}
	return args.charAssets ?? undefined;
};

const texts: Record<TextKey, (args: RenderArgs) => string | undefined> = {
	userName: (args) => (args.consistantChar ? "username" : getUserName()),
	persona: () => getPersonaPrompt(),
	charName: (args) => {
		if (args.consistantChar) return "botname";
		const char = selected(args);
		if (char) return char.nickname || char.name;
		return typeof args.chara === "string" ? args.chara : args.chara?.name;
	},
	charId: (args) => selected(args)?.chaId,
	chatId: (args) => selectedChat(args)?.id,
	personality: (args) => characterText(args, "personality"),
	description: (args) => characterText(args, "desc"),
	scenario: (args) => characterText(args, "scenario"),
	exampleMsg: (args) => characterText(args, "exampleMessage"),
	authorNote: (args) => {
		const note = selectedChat(args)?.note;
		if (note) return note;
		for (const item of args.db.promptTemplate ?? []) {
			if (item.type === "authornote" && item.defaultText)
				return item.defaultText;
		}
		return "";
	},
	currentRole: (args) => args.cbsConditions?.chatRole || undefined,
	defaultRole: (args) => args.role,
	greeting: (args) => {
		const chat = selectedChat(args);
		if (!chat) return undefined;
		// An older chat may still point to a deleted alternate greeting.
		const char = selected(args);
		return (chat.fmIndex === -1
			? char?.firstMessage
			: char?.alternateGreetings?.[chat.fmIndex]) ?? "";
	},
	greetingIndex: (args) => selectedChat(args)?.fmIndex?.toString(),
	mainPrompt: ({ db }) => db.mainPrompt,
	jailbreak: ({ db }) => db.jailbreak,
	globalNote: ({ db }) => db.globalNote,
	triggerId: () => get(CurrentTriggerIdStore) ?? undefined,
	version: () => appVer,
	platform: () => "node",
	hostLanguage: ({ db }) => db.language,
	browserLanguage: () => navigator.language,
	screenWidth: () => window.innerWidth.toString(),
	screenHeight: () => window.innerHeight.toString(),
	maxContext: ({ db }) => db.maxContext?.toString(),
	modelFullName: (args) => model(args).name ?? model(args).id,
	modelShortName: (args) => model(args).shortName ?? model(args).name ?? model(args).id,
	modelInternalId: (args) => model(args).internalID ?? model(args).id,
	mainModel: ({ db }) => db.aiModel,
	auxModel: ({ db }) => db.subModel,
	modelFormat: (args) => model(args).format?.toString(),
	modelProvider: (args) => model(args).provider?.toString(),
	modelTokenizer: (args) => model(args).tokenizer?.toString(),
};

const bools: Record<BoolKey, (args: RenderArgs) => boolean> = {
	isGroup: (args) => !selected(args),
	isCharGroup: () => false,
	isMobile: () => false,
	isGreeting: (args) => !!args.cbsConditions?.firstmsg,
	jailbreakOn: ({ db }) => !!db.jailbreakToggle,
	canPrefill: (args) => {
		if (!args.db.aiModel) return false;
		const { format, flags } = model(args);
		return format === LLMFormat.Anthropic ||
			format === LLMFormat.AnthropicLegacy
			? flags.includes(LLMFlags.hasPrefill)
			: args.db.aiModel.startsWith("claude");
	},
};

const lists: Record<
	ListKey,
	(args: RenderArgs) => readonly unknown[] | undefined
> = {
	messages: (args) => selectedMessages(args),
	messageTexts: (args) => selectedMessages(args),
	messageRoles: (args) => selectedMessages(args),
	emotions: (args) => selected(args)?.emotionImages,
	assets: (args) => characterAssets(args),
	displays: (args) => {
		const char = selected(args);
		if (!char) return undefined;
		if (!char.prebuiltAssetCommand) return [];
		const excludes = char.prebuiltAssetExclude ?? [];
		return (
			characterAssets(args)?.filter((asset) => !excludes.includes(asset[1])) ?? []
		);
	},
	charLorebooks: (args) => {
		const char = argCharacter(args);
		return char ? char.globalLore ?? [] : undefined;
	},
	chatLorebooks: (args) => {
		const chat = selectedChat(args);
		return chat ? chat.localLore ?? [] : undefined;
	},
	moduleLorebooks: () => getModuleLorebooks(),
};

const isSerializedListKey = (key: ListKey): key is SerializedListKey =>
	key === "messages" ||
	key === "charLorebooks" ||
	key === "chatLorebooks" ||
	key === "moduleLorebooks";

const listItems: Record<ListKey, (item: never) => string> = {
	messages: (message: Message) => JSON.stringify(message),
	messageTexts: (message: Message) => message.data,
	messageRoles: (message: Message) => message.role,
	emotions: (image: string[]) => image[0],
	assets: (asset: string[]) => asset[0],
	displays: (asset: string[]) => asset[0],
	charLorebooks: (lore: loreBook) => JSON.stringify(lore),
	chatLorebooks: (lore: loreBook) => JSON.stringify(lore),
	moduleLorebooks: (lore: loreBook) => JSON.stringify(lore),
};

const list = (key: ListKey, args: RenderArgs) => {
	if (!(key in args.lists)) {
		args.lists[key] = lists[key](args);
	}
	return args.lists[key];
};

const host: RCBSHost<RenderArgs> = {
	getText: (key, args) => {
		if (!(key in args.texts)) {
			args.texts[key] = texts[key](args) ?? undefined;
		}
		return args.texts[key];
	},
	getBool: (key, args) => {
		if (!(key in args.bools)) {
			args.bools[key] = bools[key](args);
		}
		return args.bools[key]!;
	},
	getListItem: (key, at, args) => {
		const items = list(key, args);
		const item = items?.[at];
		if (item === undefined) return undefined;
		if (isSerializedListKey(key)) {
			const serialized = ((args.serializedLists ??= {})[key] ??= new Array<
				string | undefined
			>(items.length));
			let cached = serialized[at];
			if (cached === undefined) {
				cached = JSON.stringify(item);
				serialized[at] = cached;
			}
			return cached;
		}
		return listItems[key](item as never);
	},
	getListLen: (key, args) => list(key, args)?.length,
	// Like upstream, chat variables belong to the active chat even with a supplied DB.
	setChatVar: (key, value, args) => {
		args.pendingVars.set(key, value);
	},
	getChatVar: (key, args) => {
		if (args.pendingVars.has(key)) {
			return (
				args.pendingVars.get(key) ??
				getDefaultChatVar(key, liveChar(args)?.defaultVariables)
			);
		}
		const char = liveChar(args);
		if (!char) return "null";
		const chat = liveChat(args);
		if (!chat) return "null";
		return getChatVarOf(chat, key, char.defaultVariables);
	},
	getGlobalVar: (key, args) => {
		const cache = (args.globalVars ??= new Map());
		if (cache.has(key)) return cache.get(key)!;
		const value = getGlobalChatVar(key);
		cache.set(key, value);
		return value;
	},
	getCurrIndex: ({ chatID }) => (chatID >= 0 ? chatID : undefined),
	getLastMsg: (role, end, args) => {
		const messages = selectedMessages(args);
		if (!messages) return undefined;
		for (let i = Math.min(end, messages.length) - 1; i >= 0; i--) {
			if (messages[i]?.role === role) return i;
		}
		return undefined;
	},
	getMsgTime: (at, args) => {
		const message = selectedMessages(args)?.[at];
		return message && (message.time ?? null);
	},
	isModuleEnabled: (name, args) => findModule(name, args) !== undefined,
	getModuleAsset: (name, at, args) => moduleAssets(name, args)?.[at]?.[0],
	getModuleAssetLen: (name, args) => moduleAssets(name, args)?.length,
};

let ready = false;

export async function loadRapidCBS(): Promise<void> {
	try {
		await initPanpkaRcbs(wasmUrl, host);
		ready = true;
	} catch (error) {
		console.error(
			"Failed to load RapidCBS, using the legacy CBS parser",
			error,
		);
	}
}

export function tryRapidCBS(
	text: string,
	arg: ParserArg,
	db: Database,
	chara: character | string | null,
): string | null {
	if (!ready || db?.useLegacyCBS) return null;
	// The legacy parser is calling itself, so let it finish.
	if (arg.functions || arg.var || arg.callStack) return null;
	const pendingVars: RenderArgs["pendingVars"] = new Map();
	const renderArgs: RenderArgs = {
		...arg,
		db,
		chara,
		compat: "panpka",
		pendingVars,
		lists: {},
		texts: {},
		bools: {},
	};
	let output: string;
	try {
		output = rcbsChatParser<RenderArgs>(text, renderArgs);
	} catch (error) {
		// As upstream does, stop on resource limits instead of replaying the same input in JS.
		const message = error instanceof Error ? error.message : String(error);
		if (message.includes("depth budget")) return "ERROR: Call stack limit reached";
		if (message.includes("alloc budget")) return "ERROR: Allocation limit reached";
		console.error("RapidCBS failed, using the legacy CBS parser", error);
		return null;
	}
	if (pendingVars.size) {
		const chat = liveChat(renderArgs);
		if (chat) {
			for (const [key, value] of pendingVars) {
				setChatVarOf(chat, key, value as string);
			}
		}
	}
	return output;
}
