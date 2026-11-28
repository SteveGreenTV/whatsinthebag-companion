import assert from 'node:assert/strict';
import test from 'node:test';
import {
	cleanSnapshotTooltipText,
	formatMoney,
	formatMoneyDenominations,
	formatSnapshotMoney,
	getSnapshotMoneyBreakdown,
	getSnapshotEquipmentSlots,
	getSnapshotItems,
	getSnapshotItemCounts,
	getSnapshotSellPriceAmounts,
	getSnapshotTooltipLines,
	groupSnapshotItemsBySubcategory,
	isLuaTable,
	isSnapshotEquipmentItem,
	parseSavedVariables,
	snapshotCharacterMatchesNameSearch,
	snapshotItemMatchesStatus,
	snapshotMatchesNameSearch,
	sortSnapshotItems,
	tableValues,
} from '../src/saved-variables.ts';

test('formats saved money without treating missing or invalid values as zero', () => {
	assert.equal(formatSnapshotMoney(0), '0c');
	assert.equal(formatSnapshotMoney(12345), '1g 23s 45c');
	assert.equal(formatSnapshotMoney(100), '1s 0c');
	assert.equal(formatSnapshotMoney(undefined), null);
	assert.equal(formatSnapshotMoney(-1), null);
	assert.equal(formatSnapshotMoney(1.5), null);
	assert.equal(formatSnapshotMoney(Number.MAX_SAFE_INTEGER + 1), null);
	assert.equal(formatMoney(10, 100), '10c-1s 0c');
	assert.deepEqual(formatMoneyDenominations(0), ['', '', '0c']);
	assert.deepEqual(formatMoneyDenominations(100), ['', '1s', '0c']);
	assert.deepEqual(formatMoneyDenominations(12345), ['1g', '23s', '45c']);
	assert.deepEqual(formatMoneyDenominations(10000), ['1g', '0s', '0c']);
});

test('summarizes all saved characters and distinguishes unavailable balances', () => {
	const account = { characterSnapshots: {
		b: { name: 'Same', realm: 'Zulu', bags: { money: 0 } },
		a: { name: 'Same', realm: 'Alpha', bags: { money: 12345 } },
		missing: { name: 'Bank only', characterBank: {} },
		invalid: { name: 'Invalid', bags: { money: -1 } },
		empty: { name: 'No snapshot' },
	} };
	assert.deepEqual(getSnapshotMoneyBreakdown(account), {
		characters: [
			{ name: 'Bank only', realm: '', money: null },
			{ name: 'Invalid', realm: '', money: null },
			{ name: 'Same', realm: 'Alpha', money: 12345 },
			{ name: 'Same', realm: 'Zulu', money: 0 },
		],
		total: 12345,
		incomplete: true,
	});
	assert.deepEqual(getSnapshotMoneyBreakdown({ characterSnapshots: { a: { bags: {} } } }), {
		characters: [{ name: 'a', realm: '', money: null }], total: null, incomplete: true,
	});
	assert.deepEqual(getSnapshotMoneyBreakdown({ characterSnapshots: { a: { bags: { money: 0 } } } }), {
		characters: [{ name: 'a', realm: '', money: 0 }], total: 0, incomplete: false,
	});
	assert.equal(getSnapshotMoneyBreakdown({ characterSnapshots: {
		a: { bags: { money: Number.MAX_SAFE_INTEGER } }, b: { bags: { money: 1 } },
	} }).total, null);
});

test('reads saved Blizzard tooltip lines and cleans WoW markup', () => {
	const item = {
		tooltipLines: {
			1: { type: 22, leftText: '|cffa335eeRing of the Kirin Tor|r' },
			2: { type: 1 },
			3: { type: 11, leftText: 'Sell Price: 21|TInterface\\MoneyFrame\\UI-GoldIcon:0|t' },
			4: { type: 11, leftText: 'Sell Price:', price: 2105, maxPrice: 2105 },
		},
	};

	assert.equal(getSnapshotTooltipLines(item).length, 4);
	assert.equal(cleanSnapshotTooltipText(item.tooltipLines[1].leftText), 'Ring of the Kirin Tor');
	assert.equal(cleanSnapshotTooltipText(item.tooltipLines[3].leftText), 'Sell Price: 21g');
	assert.equal(item.tooltipLines[4].price, 2105);
	assert.equal(
		cleanSnapshotTooltipText('Use: Teleports the caster to Dalaran. (30 |4Min:Min; Cooldown)'),
		'Use: Teleports the caster to Dalaran. (30 Min Cooldown)',
	);
	assert.equal(
		cleanSnapshotTooltipText('Restores 7%.|n1 |4Charge:Charges; remaining.'),
		'Restores 7%.\n1 Charge remaining.',
	);
	assert.equal(cleanSnapshotTooltipText('4 |4Charge:Charges; remaining.'), '4 Charges remaining.');
	assert.equal(
		cleanSnapshotTooltipText('Quality: |A:Professions-Icon-Quality-12-Tier2-Small:38:40:0:-1|a'),
		'Quality: 2',
	);
	assert.equal(
		cleanSnapshotTooltipText('Quality: |A:Professions-Icon-Quality-Tier3-Small:26:26:0:-1|a'),
		'Quality: 3',
	);
	assert.equal(cleanSnapshotTooltipText('|cFF 0FF 0Heroic|r |cFF 0FF 0Warforged|r'), 'Heroic Warforged');
	assert.equal(cleanSnapshotTooltipText('|cFF 0FFFFRank 15|r'), 'Rank 15');
	assert.deepEqual(getSnapshotSellPriceAmounts(20, 4), { each: 5, total: 20 });
	assert.deepEqual(getSnapshotSellPriceAmounts(80, 80), { each: 1, total: 80 });
});

test('alt search matches literal case-insensitive terms in one saved item name', () => {
	const bags = { bags: { 1: { items: {
		1: { name: 'Greater Healing Potion', category: 'Consumable' },
		3: { name: 'Plate [Helm]' },
		4: { itemID: 123, category: 'Healing' },
	} } } };
	const bank = { bags: { 2: { items: { 1: { name: 'Greater Mana Potion' } } } } };
	assert.equal(snapshotMatchesNameSearch(bags, '  HEALING\t potion  '), true);
	assert.equal(snapshotMatchesNameSearch(bank, 'healing potion'), false);
	assert.equal(snapshotMatchesNameSearch(bank, 'mana potion'), true);
	assert.equal(snapshotMatchesNameSearch(bags, 'potion helm'), false);
	assert.equal(snapshotMatchesNameSearch(bags, '[helm]'), true);
	assert.equal(snapshotMatchesNameSearch(bags, 'name:plate'), false);
	assert.equal(snapshotMatchesNameSearch(bags, 'consumable'), false);
	assert.equal(snapshotMatchesNameSearch(bags, '123'), false);
	assert.equal(snapshotMatchesNameSearch(bags, '  '), false);
	assert.equal(snapshotMatchesNameSearch(undefined, 'potion'), false);
	assert.equal(snapshotMatchesNameSearch({ bags: {} }, 'potion'), false);
});

test('upgradeable status also matches fully upgraded snapshot items', () => {
	assert.equal(snapshotItemMatchesStatus({ upgradeable: true }, 'upgradeable'), true);
	assert.equal(snapshotItemMatchesStatus({
		upgradeable: false,
		upgradeInfo: { trackString: 'Champion', currentLevel: 6, maxLevel: 6 },
	}, 'upgradeable'), true);
	assert.equal(snapshotItemMatchesStatus({
		upgradeable: false,
		upgradeInfo: { trackString: 'Champion', currentLevel: 5, maxLevel: 6 },
	}, 'upgradeable'), false);
	assert.equal(snapshotItemMatchesStatus({ upgradeable: false }, 'upgradeable'), false);
	assert.equal(snapshotItemMatchesStatus({}, 'upgradeable'), true);
	assert.equal(snapshotItemMatchesStatus({
		upgradeable: true,
		upgradeInfo: { trackString: 'Champion', currentLevel: 0, maxLevel: 0 },
	}, 'upgradeable'), false);
});

test('equipment filters and item-level sorting follow addon precedence only when enabled', () => {
	const items = [
		{ name: 'Chest', equipLoc: 'INVTYPE_CHEST', itemLevel: 300 },
		{ name: 'Zulu Head', equipLoc: 'INVTYPE_HEAD', itemLevel: 100 },
		{ name: 'Unknown Head', equipLoc: 'INVTYPE_HEAD' },
		{ name: 'Alpha Head', equipLoc: 'INVTYPE_HEAD', itemLevel: 200 },
		{ name: 'Potion', equipLoc: '' },
	];
	assert.equal(isSnapshotEquipmentItem(items[0]), true);
	assert.equal(isSnapshotEquipmentItem(items[4]), false);
	assert.deepEqual(getSnapshotEquipmentSlots({ equipLoc: 'INVTYPE_WEAPON' }).map((slot) => slot.name), ['Main Hand', 'Off Hand']);
	assert.deepEqual(getSnapshotEquipmentSlots({ equipped: true, equipLoc: 'INVTYPE_WEAPON', equipmentSlotName: 'SecondaryHandSlot' }).map((slot) => slot.name), ['Off Hand']);
	assert.deepEqual(getSnapshotEquipmentSlots({ equipped: true, equipLoc: 'INVTYPE_RANGED', equipmentSlotName: 'MainHandSlot' }).map((slot) => slot.name), ['Main Hand']);
	assert.deepEqual(
		sortSnapshotItems(items, { equipment: false, sortByItemLevel: false }).map((item) => item.name),
		['Alpha Head', 'Chest', 'Potion', 'Unknown Head', 'Zulu Head'],
	);
	assert.deepEqual(
		sortSnapshotItems(items, { equipment: false, sortByItemLevel: true }).map((item) => item.name),
		['Chest', 'Alpha Head', 'Zulu Head', 'Potion', 'Unknown Head'],
	);
	assert.deepEqual(
		sortSnapshotItems(items, { equipment: true, sortByItemLevel: true }).map((item) => item.name),
		['Alpha Head', 'Zulu Head', 'Unknown Head', 'Chest', 'Potion'],
	);
});

test('snapshot items can include or exclude captured equipment without changing the saved data', () => {
	const carried = { name: 'Carried helmet', equipLoc: 'INVTYPE_HEAD' };
	const equipped = { name: 'Worn helmet', equipLoc: 'INVTYPE_HEAD', equipped: true };
	const embeddedEquipped = { name: 'Stale embedded helmet', equipLoc: 'INVTYPE_HEAD', equipped: true };
	const snapshot = { bags: { 1: { items: { 1: carried, 2: embeddedEquipped } } } };
	const equipment = { items: { 1: equipped } };
	assert.deepEqual(getSnapshotItems(snapshot, equipment), [carried, equipped]);
	assert.deepEqual(getSnapshotItems(snapshot, equipment, false), [carried]);
	assert.deepEqual(getSnapshotItems(snapshot, null), [carried]);
	assert.deepEqual(snapshot.bags[1].items, { 1: carried, 2: embeddedEquipped });
	assert.deepEqual(equipment.items, { 1: equipped });
});

test('subcategory grouping merges across categories and keeps unresolved metadata last', () => {
	const items = [
		{ category: 'Armor', itemSubtype: 'Cloth', name: 'Zulu' },
		{ category: 'Weapon', itemSubtype: 'Cloth', name: 'Alpha' },
		{ category: 'Armor', itemSubtype: 'Leather', name: 'Hide' },
		{ category: 'Other', name: 'Unresolved' },
	];
	const groups = groupSnapshotItemsBySubcategory(items);
	assert.deepEqual(groups.map(([subcategory]) => subcategory), ['Cloth', 'Leather', '']);
	assert.deepEqual(sortSnapshotItems(groups[0][1], { equipment: false, sortByItemLevel: false }).map((item) => item.name), ['Alpha', 'Zulu']);
});

test('Alt character search matches either storage without combining terms across items', () => {
	const character = {
		bags: { bags: { 1: { items: { 1: { name: 'Greater Healing Potion' } } } } },
		equipment: { items: { 1: { name: 'Captured Headpiece' } } },
		characterBank: { bags: { 2: { items: { 1: { name: 'Greater Mana Potion' } } } } },
	};
	assert.equal(snapshotCharacterMatchesNameSearch(character, 'mana potion'), true);
	assert.equal(snapshotCharacterMatchesNameSearch(character, 'captured headpiece'), true);
	assert.equal(snapshotMatchesNameSearch(character.bags, 'captured headpiece', character.equipment), true);
	assert.equal(snapshotMatchesNameSearch(character.characterBank, 'captured headpiece', character.equipment), true);
	assert.equal(snapshotCharacterMatchesNameSearch(character, 'healing mana'), false);
	assert.equal(snapshotCharacterMatchesNameSearch(character, '  '), false);
});

test('counts item stacks across each character and the Warband Bank', () => {
	const account = {
		characterSnapshots: {
			'Player-1': {
				name: 'Ada', realm: 'Area 52',
				bags: { bags: { 1: { items: { 1: { itemID: 42, count: 3 }, 2: { itemID: 42 } } } } },
				characterBank: { bags: { 2: { items: { 1: { itemID: 42, count: 2 } } } } },
			},
			'Player-2': {
				name: 'Bex', realm: 'Dalaran',
				characterBank: { bags: { 3: { items: { 1: { itemID: 42, count: 4 } } } } },
			},
		},
		warbandSnapshot: { bags: { 4: { items: {
			1: { itemID: 42, count: 2 },
			2: { itemID: 7, count: 9 },
			3: { itemID: 42, count: 99, equipped: true },
		} } } },
	};

	assert.deepEqual(getSnapshotItemCounts(account, 42), {
		characters: [
			{ name: 'Ada', realm: 'Area 52', count: 6 },
			{ name: 'Bex', realm: 'Dalaran', count: 4 },
		],
		warbandCount: 2,
		total: 12,
	});
	assert.deepEqual(getSnapshotItemCounts(account, 99), { characters: [], warbandCount: 0, total: 0 });
});

test('counts same item IDs by saved item name', () => {
	const account = {
		characterSnapshots: {
			'Player-1': {
				name: 'Ada', realm: 'Area 52',
				bags: { bags: { 1: { items: {
					1: { itemID: 42, name: 'Variant A', count: 3 },
					2: { itemID: 42, name: 'Variant B', count: 5 },
				} } } },
			},
		},
		warbandSnapshot: { bags: { 2: { items: {
			1: { itemID: 42, name: 'Variant A', count: 2 },
		} } } },
	};

	assert.deepEqual(getSnapshotItemCounts(account, 42, 'Variant A'), {
		characters: [{ name: 'Ada', realm: 'Area 52', count: 3 }],
		warbandCount: 2,
		total: 5,
	});
	assert.deepEqual(getSnapshotItemCounts(account, 42, 'Variant B'), {
		characters: [{ name: 'Ada', realm: 'Area 52', count: 5 }],
		warbandCount: 0,
		total: 5,
	});
	assert.deepEqual(getSnapshotItemCounts(account, 42).total, 10);
});

test('counts captured equipment once with the character and overall totals', () => {
	const account = {
		characterSnapshots: {
			'Player-1': {
				name: 'Ada', realm: 'Area 52',
				bags: { bags: { 1: { items: { 1: { itemID: 42, count: 2 } } } } },
				equipment: { capturedAt: 1700000000, items: {
					1: { itemID: 42, name: 'Equipped Variant', count: 1 },
					2: { itemID: 42, name: 'Other Variant', count: 1 },
				} },
			},
		},
	};

	assert.deepEqual(getSnapshotItemCounts(account, 42), {
		characters: [{ name: 'Ada', realm: 'Area 52', count: 4 }],
		warbandCount: 0,
		total: 4,
	});
	assert.deepEqual(getSnapshotItemCounts(account, 42, 'Equipped Variant'), {
		characters: [{ name: 'Ada', realm: 'Area 52', count: 1 }],
		warbandCount: 0,
		total: 1,
	});
});

test('parses character and shared bank snapshots with escaped strings', () => {
	const account = parseSavedVariables(String.raw`-- SavedVariables
WhatsInTheBagAccountDB = {
	characterSnapshots = {
		["Player-1"] = {
			name = "A\"da",
			realm = "Area 52",
			bags = { capturedAt = 1700000000, money = 12345, bags = { [1] = { name = "Backpack", capacity = 4, items = {} } } },
			equipment = { capturedAt = 1700000000, items = { [1] = { itemID = 42, name = "Captured Headpiece" } } },
			characterBank = nil,
		},
	},
	warbandSnapshot = { capturedAt = 1700001000, bags = {} },
	unknownFutureField = true,
}`);

	assert.equal(isLuaTable(account.characterSnapshots), true);
	assert.equal(account.characterSnapshots['Player-1'].name, 'A"da');
	assert.equal(account.characterSnapshots['Player-1'].characterBank, undefined);
	assert.equal(account.characterSnapshots['Player-1'].equipment.items[1].name, 'Captured Headpiece');
	assert.equal(formatSnapshotMoney(account.characterSnapshots['Player-1'].bags.money), '1g 23s 45c');
	assert.equal(account.warbandSnapshot.capturedAt, 1700001000);
});

test('supports implicit table entries, semicolon separators, and sparse numeric keys', () => {
	const account = parseSavedVariables('WhatsInTheBagAccountDB = { characterSnapshots = {}, values = { "first"; [3] = "third"; "second" } }');
	assert.deepEqual(tableValues(account.values), ['first', 'second', 'third']);
});

test('rejects executable Lua and non-literal expressions', () => {
	assert.throws(() => parseSavedVariables('WhatsInTheBagAccountDB = os.execute("bad")'));
	assert.throws(() => parseSavedVariables('WhatsInTheBagAccountDB = { value = function() end }'), /Only literal values/);
	assert.throws(() => parseSavedVariables('WhatsInTheBagAccountDB = setmetatable({}, {})'));
});

test('rejects unexpected root variables, malformed tables, and wrong snapshot shapes', () => {
	assert.throws(() => parseSavedVariables('SomeOtherDB = {}'), /Expected the WhatsInTheBagAccountDB assignment/);
	assert.throws(() => parseSavedVariables('WhatsInTheBagAccountDB = { x = { }'));
	assert.throws(() => parseSavedVariables('WhatsInTheBagAccountDB = { characterSnapshots = true }'), /characterSnapshots field must be a table/);
	assert.throws(() => parseSavedVariables('WhatsInTheBagAccountDB = { characterSnapshots = { ["Player-1"] = { equipment = true } } }'), /equipment is not a table/);
	assert.throws(() => parseSavedVariables('WhatsInTheBagAccountDB = {}; run()'));
});