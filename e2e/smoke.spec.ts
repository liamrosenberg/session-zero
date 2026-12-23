import fs from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';

async function stubOfflineAndOpenStandalone(page: Page, mode: 'edit' | 'play' = 'edit') {
  // Never allow any external Supabase traffic during E2E runs
  await page.route(/supabase\.(co|in)/i, (route) => route.abort());

  await page.goto('/');

  // Wait for compendium to finish loading and top nav to mount
  const standaloneBtn = page.getByRole('button', { name: /^Standalone/i });
  await expect(standaloneBtn).toBeVisible({ timeout: 15_000 });
  await standaloneBtn.click();

  const modeGroup = page.getByRole('group', { name: 'Character sheet mode' });
  await expect(modeGroup).toBeVisible();

  if (mode === 'edit') {
    await modeGroup.getByRole('button', { name: /^Edit$/i }).click();
    await expect(page.getByPlaceholder('Character name')).toBeVisible({ timeout: 20_000 });
  } else {
    await modeGroup.getByRole('button', { name: /^Play$/i }).click();
  }
}

async function saveActiveCharacter(page: Page) {
  const saveBtn = page.getByRole('button', { name: /^(Save|Saved|Saving…)$/ });
  await expect(saveBtn).toBeVisible();
  const label = (await saveBtn.textContent())?.trim();
  if (label === 'Save') {
    await saveBtn.click();
  }
  await expect(page.getByRole('button', { name: /^Saved$/ })).toBeVisible();
}

test.describe('Session Zero Core E2E Smoke Suite', () => {
  test('1. Boot & Character Creation (zero console/page errors)', async ({ page }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });

    await stubOfflineAndOpenStandalone(page, 'edit');

    // Create a fresh 2024 character
    await page.getByRole('button', { name: /^New$/i }).click();
    await page.getByRole('button', { name: '2024', exact: true }).click();

    const nameInput = page.getByPlaceholder('Character name');
    await nameInput.fill('Elandra Voss');
    await nameInput.blur();

    await page.getByLabel('Species / Race').selectOption('elf-xphb');
    await page.getByLabel('Class 1', { exact: true }).selectOption('fighter-xphb');

    // Verify computed sheet reflects updated identity, class, and core stats
    await expect(page.getByRole('heading', { name: 'Elandra Voss' })).toBeVisible();
    await expect(page.getByText(/Fighter 1/)).toBeVisible();
    await expect(page.getByText(/\+2/).first()).toBeVisible();

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('2. Multiclass Warning Banner appears on unmet prereqs and clears when met (1d)', async ({
    page,
  }) => {
    await stubOfflineAndOpenStandalone(page, 'edit');
    await page.getByRole('button', { name: '2024', exact: true }).click();

    // Ensure starting Fighter with STR 15 and INT 12 (fails Wizard INT 13+ prerequisite)
    await page.getByLabel('Class 1', { exact: true }).selectOption('fighter-xphb');
    const intInput = page.getByLabel('INT base score');
    await intInput.fill('12');
    await intInput.press('Enter');

    // Add Wizard as second class
    await page.getByRole('button', { name: 'Add Class' }).click();
    await page.getByLabel('Class 2', { exact: true }).selectOption('wizard-xphb');

    const warningAlert = page.getByRole('alert', { name: 'Multiclass prerequisite warnings' });
    await expect(warningAlert).toBeVisible();
    await expect(warningAlert).toContainText(/Multiclass Prerequisites Unmet/i);
    await expect(warningAlert).toContainText(/Wizard.*INT 13/i);
    await expect(page.getByText(/1 Multiclass Warning/i)).toBeVisible();

    // Raise INT to 13 -> warning clears automatically
    await intInput.fill('13');
    await intInput.press('Enter');

    await expect(warningAlert).toBeHidden();
    await expect(page.getByText(/1 Multiclass Warning/i)).toBeHidden();
  });

  test('3. Play Mode <-> Edit Mode, live HP/resource tracking, rest & reload persistence', async ({
    page,
  }) => {
    await stubOfflineAndOpenStandalone(page, 'edit');
    await page.getByRole('button', { name: '2024', exact: true }).click();

    const nameInput = page.getByPlaceholder('Character name');
    await nameInput.fill('Kaelen Stone');
    await nameInput.blur();
    await page.getByLabel('Class 1', { exact: true }).selectOption('fighter-xphb');

    // Switch to Play Mode
    await page
      .getByRole('group', { name: 'Character sheet mode' })
      .getByRole('button', { name: /^Play$/i })
      .click();

    // Skills & Proficiencies tab is removed; abilities, saves, skills, passives & proficiencies stay visible in the rail
    const playTabNav = page.getByRole('navigation', { name: 'Character sheet tabs' });
    await expect(playTabNav.getByRole('button', { name: /Skills/i })).toHaveCount(0);
    const mechanicsRail = page.getByRole('complementary', { name: 'Abilities, saves, and skills' });
    await expect(mechanicsRail).toBeVisible();
    await expect(mechanicsRail.getByRole('heading', { name: 'Saving Throws' })).toBeVisible();
    await expect(mechanicsRail.getByRole('heading', { name: 'Skills (18)' })).toBeVisible();
    await expect(mechanicsRail.getByRole('heading', { name: 'Passive Senses' })).toBeVisible();
    await expect(mechanicsRail.getByRole('heading', { name: 'Proficiencies & Senses' })).toBeVisible();

    const currentHpInput = page.getByLabel('Current', { exact: true });
    const tempHpInput = page.getByLabel('Temporary HP', { exact: true });
    await expect(currentHpInput).toBeVisible();
    await expect(tempHpInput).toBeVisible();
    const initialHp = Number(await currentHpInput.inputValue());
    expect(initialHp).toBeGreaterThanOrEqual(8);

    // Set Temp HP to 12, save, and verify it persists across reload
    await tempHpInput.fill('12');
    await tempHpInput.blur();
    await expect(tempHpInput).toHaveValue('12');
    await expect(page.getByText('+12 THP')).toBeVisible();

    // Expend 1 class resource pip (Fighter Second Wind)
    const availablePip = page.getByTitle('Available — click to expend').first();
    await expect(availablePip).toBeVisible();
    await availablePip.click();
    await expect(page.getByTitle('Expended — click to restore').first()).toBeVisible();

    // Save and reload page -> Temp HP and expended resource persist via localStorage
    await saveActiveCharacter(page);
    await page.reload();

    const standaloneBtn = page.getByRole('button', { name: /^Standalone/i });
    await expect(standaloneBtn).toBeVisible({ timeout: 15_000 });
    await standaloneBtn.click();

    await expect(page.getByRole('heading', { name: 'Kaelen Stone' })).toBeVisible();
    const reloadedCurrentHp = page.getByLabel('Current', { exact: true });
    const reloadedTempHp = page.getByLabel('Temporary HP', { exact: true });
    await expect(reloadedCurrentHp).toHaveValue(String(initialHp));
    await expect(reloadedTempHp).toHaveValue('12');
    await expect(page.getByText('+12 THP')).toBeVisible();
    await expect(page.getByTitle('Expended — click to restore').first()).toBeVisible();

    // Partial damage (5): reduces Temp HP 12 -> 7 without lowering Current HP
    const deltaInput = page.getByLabel('Damage or Heal amount');
    await deltaInput.fill('5');
    await page.getByRole('button', { name: 'Damage', exact: true }).click();
    await expect(reloadedTempHp).toHaveValue('7');
    await expect(reloadedCurrentHp).toHaveValue(String(initialHp));

    // Overflow damage (10): drains remaining 7 Temp HP -> 0 and subtracts 3 from Current HP
    await deltaInput.fill('10');
    await page.getByRole('button', { name: 'Damage', exact: true }).click();
    await expect(reloadedTempHp).toHaveValue('0');
    await expect(reloadedCurrentHp).toHaveValue(String(initialHp - 3));

    // Healing restores Current HP without modifying Temp HP; clearing empty draft resolves to 0
    await reloadedTempHp.fill('4');
    await reloadedTempHp.blur();
    await expect(reloadedTempHp).toHaveValue('4');
    await deltaInput.fill('2');
    await page.getByRole('button', { name: 'Heal', exact: true }).click();
    await expect(reloadedCurrentHp).toHaveValue(String(initialHp - 1));
    await expect(reloadedTempHp).toHaveValue('4');

    await reloadedTempHp.fill('');
    await reloadedTempHp.blur();
    await expect(reloadedTempHp).toHaveValue('0');

    // Set Temp HP again and verify Long Rest restores HP, clears Temp HP -> 0, and resets pips
    await reloadedTempHp.fill('6');
    await reloadedTempHp.blur();
    await expect(reloadedTempHp).toHaveValue('6');
    await page.getByRole('button', { name: 'Long Rest' }).click();
    await expect(reloadedCurrentHp).toHaveValue(String(initialHp));
    await expect(reloadedTempHp).toHaveValue('0');
    await expect(page.getByTitle('Expended — click to restore')).toHaveCount(0);
  });

  test('4. Wizard Dual Spellbook (Edit Mode cap) & Play Mode Scroll Copy', async ({ page }) => {
    await stubOfflineAndOpenStandalone(page, 'edit');
    await page.getByRole('button', { name: '2024', exact: true }).click();

    const nameInput = page.getByPlaceholder('Character name');
    await nameInput.fill('Talia Quill');
    await nameInput.blur();
    await page.getByLabel('Class 1', { exact: true }).selectOption('wizard-xphb');

    // Verify Level-Up Spellbook cap & picker in Edit Mode
    await expect(page.getByRole('heading', { name: 'Level-Up Spellbook' })).toBeVisible();
    await expect(page.getByText('0 / 6 Spells')).toBeVisible();

    await page.getByRole('button', { name: 'Add Level-Up Spell' }).click();
    await page.getByPlaceholder('Search Wizard level-up spells...').fill('Shield');
    await page.getByTitle('Add Shield to Level-Up Spellbook').first().click();

    await expect(page.getByText('1 / 6 Spells')).toBeVisible();

    // Switch to Play Mode -> Spellcasting tab -> transcribe scroll via Copy Spell
    await page
      .getByRole('group', { name: 'Character sheet mode' })
      .getByRole('button', { name: /^Play$/i })
      .click();
    await page
      .getByRole('navigation', { name: 'Character sheet tabs' })
      .getByRole('button', { name: /^Spellcasting/i })
      .click();

    await page.getByRole('button', { name: 'Copy Spell' }).click();
    await page
      .getByPlaceholder('Search Wizard spells to transcribe from scroll or book...')
      .fill('Detect Magic');
    await page.getByRole('button', { name: /^Copy$/ }).first().click();

    const copiedTab = page.getByRole('button', { name: /^Copied \(1\)$/ });
    await expect(copiedTab).toBeVisible();
    await copiedTab.click();
    await expect(page.getByText('Detect Magic').first()).toBeVisible();
  });

  test('5. Druid Wild Shape Known Forms picker, lazy stat block & Transform / Revert', async ({
    page,
  }) => {
    await stubOfflineAndOpenStandalone(page, 'edit');
    await page.getByRole('button', { name: '2024', exact: true }).click();

    const nameInput = page.getByPlaceholder('Character name');
    await nameInput.fill('Rowan Moss');
    await nameInput.blur();

    // Build Level 2 2024 Druid to unlock Wild Shape Known Forms
    await page.getByLabel('Class 1', { exact: true }).selectOption('druid-xphb');
    await page.getByLabel('Increase Class 1 level').click();

    // Switch to Play Mode so Transform / Revert controls are visible
    await page
      .getByRole('group', { name: 'Character sheet mode' })
      .getByRole('button', { name: /^Play$/i })
      .click();

    await expect(page.getByRole('heading', { name: 'Wild Shape Known Forms' })).toBeVisible();
    await expect(page.getByText(/Known Forms: 0 \/ 4/)).toBeVisible();

    // Open Beast picker, search Wolf, and add it
    await page.getByRole('button', { name: 'Add Beast Form' }).click();
    const beastSearch = page.getByPlaceholder(/Search eligible Beasts/i);
    await expect(beastSearch).toBeVisible();
    await beastSearch.fill('Wolf');

    const wolfOption = page.getByRole('button', { name: /^Wolf\b/i }).first();
    await expect(wolfOption).toBeVisible();
    await wolfOption.click();

    await expect(page.getByText(/Known Forms: 1 \/ 4/)).toBeVisible();

    // Open lazy-loaded Beast stat block
    await page.getByRole('button', { name: 'Stat Block' }).first().click();
    await expect(page.getByText(/Bite/i).first()).toBeVisible();

    // Transform -> Active Wild Shape banner appears -> Revert clears it
    await page.getByRole('button', { name: 'Transform', exact: true }).first().click();
    await expect(page.getByText('Active Wild Shape')).toBeVisible();

    await page.getByRole('button', { name: 'Revert', exact: true }).first().click();
    await expect(page.getByText('Active Wild Shape')).toBeHidden();
  });

  test('6. JSON Export & Import round-trip preserves HP edits and Copied Spells', async ({
    page,
  }, testInfo) => {
    await stubOfflineAndOpenStandalone(page, 'edit');
    await page.getByRole('button', { name: '2024', exact: true }).click();

    const nameInput = page.getByPlaceholder('Character name');
    await nameInput.fill('Vespera Night');
    await nameInput.blur();
    await page.getByLabel('Class 1', { exact: true }).selectOption('wizard-xphb');

    // Add a Level-Up spell
    await page.getByRole('button', { name: 'Add Level-Up Spell' }).click();
    await page.getByPlaceholder('Search Wizard level-up spells...').fill('Magic Missile');
    await page.getByTitle('Add Magic Missile to Level-Up Spellbook').first().click();

    // Switch to Play Mode, apply damage, and transcribe a Copied Spell
    await page
      .getByRole('group', { name: 'Character sheet mode' })
      .getByRole('button', { name: /^Play$/i })
      .click();

    const currentHpInput = page.getByLabel('Current');
    const startHp = Number(await currentHpInput.inputValue());
    await page.getByLabel('Damage or Heal amount').fill('3');
    await page.getByRole('button', { name: 'Damage', exact: true }).click();
    const expectedHp = startHp - 3;
    await expect(currentHpInput).toHaveValue(String(expectedHp));

    await page
      .getByRole('navigation', { name: 'Character sheet tabs' })
      .getByRole('button', { name: /^Spellcasting/i })
      .click();
    await page.getByRole('button', { name: 'Copy Spell' }).click();
    await page
      .getByPlaceholder('Search Wizard spells to transcribe from scroll or book...')
      .fill('Detect Magic');
    await page.getByRole('button', { name: /^Copy$/ }).first().click();
    await expect(page.getByRole('button', { name: /^Copied \(1\)$/ })).toBeVisible();

    await saveActiveCharacter(page);

    // Export JSON via TopBar More menu
    await page.getByRole('button', { name: 'More character actions' }).click();
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('menuitem', { name: 'Export JSON' }).click();
    const download = await downloadPromise;

    const exportPath = testInfo.outputPath('vespera-night.json');
    await download.saveAs(exportPath);
    const exportedJson = JSON.parse(await fs.readFile(exportPath, 'utf8'));
    expect(exportedJson.data.name).toBe('Vespera Night');
    expect(exportedJson.data.currentHp).toBe(expectedHp);
    expect(exportedJson.data.copiedSpells.length).toBe(1);

    // Wipe localStorage and reload to prove clean-slate import restores everything from the JSON alone
    await page.evaluate(() => window.localStorage.clear());
    await page.reload();

    const standaloneBtn = page.getByRole('button', { name: /^Standalone/i });
    await expect(standaloneBtn).toBeVisible({ timeout: 15_000 });
    await standaloneBtn.click();
    await expect(page.getByRole('heading', { name: 'Vespera Night' })).toBeHidden();

    // Import the exported JSON via TopBar More menu
    await page.getByRole('button', { name: 'More character actions' }).click();
    const fileChooserPromise = page.waitForEvent('filechooser');
    await page.getByRole('menuitem', { name: 'Import JSON' }).click();
    const fileChooser = await fileChooserPromise;
    await fileChooser.setFiles(exportPath);

    // Verify imported character retains name, HP edit, and Copied Spell without data loss
    await expect(page.getByRole('heading', { name: 'Vespera Night' })).toBeVisible();
    await expect(page.getByLabel('Current')).toHaveValue(String(expectedHp));

    await page
      .getByRole('group', { name: 'Character sheet mode' })
      .getByRole('button', { name: /^Play$/i })
      .click();
    await page
      .getByRole('navigation', { name: 'Character sheet tabs' })
      .getByRole('button', { name: /^Spellcasting/i })
      .click();
    const copiedFilter = page.getByRole('button', { name: /^Copied \(1\)$/ });
    await expect(copiedFilter).toBeVisible();
    await copiedFilter.click();
    await expect(page.getByText('Detect Magic').first()).toBeVisible();
  });

  test('7. Custom & Homebrew Escape Hatch: overrides, action/resource, custom spell, Short Rest & reload (3c)', async ({
    page,
  }) => {
    await stubOfflineAndOpenStandalone(page, 'edit');
    await page.getByRole('button', { name: '2024', exact: true }).click();

    const nameInput = page.getByPlaceholder('Character name');
    await nameInput.fill('Orin Forge');
    await nameInput.blur();
    await page.getByLabel('Class 1', { exact: true }).selectOption('fighter-xphb');

    // Capture baseline Max HP and Armor Class before adding homebrew overrides
    await page
      .getByRole('group', { name: 'Character sheet mode' })
      .getByRole('button', { name: /^Play$/i })
      .click();
    const baseMaxHp = Number(await page.getByLabel('Current').inputValue());
    const acCard = page.locator('div').filter({ hasText: /^Armor Class\d+/ }).first();
    await expect(acCard).toBeVisible();
    const acMatch = (await acCard.textContent())?.match(/^Armor Class(\d+)/);
    const baseAc = Number(acMatch?.[1]);
    expect(baseAc).toBeGreaterThanOrEqual(10);

    // Switch back to Edit Mode and expand Custom & Homebrew
    await page
      .getByRole('group', { name: 'Character sheet mode' })
      .getByRole('button', { name: /^Edit$/i })
      .click();

    await page.getByRole('button', { name: /Custom & Homebrew/i }).click();

    // 1. Stat Overrides: AC Bonus +2, Max HP Bonus +5
    await page.getByLabel('AC Bonus').fill('2');
    await page.getByLabel('Max HP Bonus').fill('5');

    // 2. Custom Feature / Action with Short Rest uses
    await page.getByRole('button', { name: /Features & Actions/i }).click();
    await page.getByRole('button', { name: 'Add Feature' }).click();
    await page.getByLabel('Feature Name').fill('Fey Blink');
    await page.getByLabel('Action Economy').selectOption('bonus');
    await page.getByLabel('Feature Max Uses').fill('2');
    await page.getByLabel('Feature Recharge').selectOption('short');
    await page.getByLabel('Feature Description').fill('Teleport 15 feet in a burst of mist.');
    await page.getByRole('button', { name: 'Create Feature' }).click();
    await expect(page.getByText('Fey Blink').first()).toBeVisible();

    // 3. Custom Spell on a non-caster Fighter
    await page.getByRole('button', { name: /Custom Spells/i }).click();
    await page.getByRole('button', { name: 'Add Custom Spell' }).click();
    await page.getByLabel('Spell Name').fill('Starbolt');
    await page.getByLabel('Spell Level').selectOption('1');
    await page.getByLabel('Spell Description').fill('A concentrated bolt of starlight.');
    await page.getByRole('button', { name: 'Create Spell' }).click();
    await expect(page.getByText('Starbolt').first()).toBeVisible();

    // Switch to Play Mode and verify boosted AC, boosted Max HP, custom Bonus Action, and custom Spell
    await page
      .getByRole('group', { name: 'Character sheet mode' })
      .getByRole('button', { name: /^Play$/i })
      .click();

    await expect(acCard).toContainText(`Armor Class${baseAc + 2}`);
    await expect(page.getByText(`/ ${baseMaxHp + 5}`)).toBeVisible();
    await expect(page.getByText('Fey Blink').first()).toBeVisible();

    // Expend 1 pip of Fey Blink directly on its action row
    const feyPip1 = page.getByRole('button', { name: 'Fey Blink use 1 (available)' });
    await expect(feyPip1).toBeVisible();
    await feyPip1.click();
    await expect(page.getByRole('button', { name: 'Fey Blink use 1 (expended)' })).toBeVisible();

    // Verify Custom Spell renders in Spellcasting tab even for a Fighter
    await page
      .getByRole('navigation', { name: 'Character sheet tabs' })
      .getByRole('button', { name: /^Spellcasting/i })
      .click();
    await expect(page.getByText('Custom / Homebrew Spells')).toBeVisible();
    await expect(page.getByText('Starbolt')).toBeVisible();

    // Return to Combat tab, take a Short Rest, and verify Fey Blink pips reset
    await page
      .getByRole('navigation', { name: 'Character sheet tabs' })
      .getByRole('button', { name: /^Combat/i })
      .click();
    await page.getByRole('button', { name: 'Short Rest' }).click();
    await page.getByRole('button', { name: 'Complete Short Rest' }).click();
    await expect(page.getByRole('button', { name: 'Fey Blink use 1 (available)' })).toBeVisible();

    // Expend 1 pip again, save, reload, and verify full persistence
    await page.getByRole('button', { name: 'Fey Blink use 1 (available)' }).click();
    await expect(page.getByRole('button', { name: 'Fey Blink use 1 (expended)' })).toBeVisible();
    await saveActiveCharacter(page);

    await page.reload();
    const standaloneBtn = page.getByRole('button', { name: /^Standalone/i });
    await expect(standaloneBtn).toBeVisible({ timeout: 15_000 });
    await standaloneBtn.click();

    await expect(page.getByRole('heading', { name: 'Orin Forge' })).toBeVisible();
    await expect(acCard).toContainText(`Armor Class${baseAc + 2}`);
    await expect(page.getByText(`/ ${baseMaxHp + 5}`)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Fey Blink use 1 (expended)' })).toBeVisible();

    await page
      .getByRole('navigation', { name: 'Character sheet tabs' })
      .getByRole('button', { name: /^Spellcasting/i })
      .click();
    await expect(page.getByText('Starbolt')).toBeVisible();
  });

  test('8. DM Initiative Shortcuts: Conditions, Conc Save DC, AoE Full/Half, and Encounter Preset Replace Monsters (3b)', async ({
    page,
  }) => {
    await page.route(/supabase\.(co|in)/i, (route) => route.abort());
    await page.goto('/');

    // Create a campaign as DM in local mode
    const campaignInput = page.getByPlaceholder(/Curse of Strahd/i);
    await expect(campaignInput).toBeVisible({ timeout: 15_000 });
    await campaignInput.fill('Goblin Warren');
    await page.getByRole('button', { name: 'Create', exact: true }).click();

    // Create a character in the campaign so we have a party PC to preserve during Replace Monsters
    await expect(page.getByRole('button', { name: /New Character/i })).toBeVisible();
    await page.getByRole('button', { name: /New Character/i }).click();
    const nameInput = page.getByPlaceholder('Character name');
    await expect(nameInput).toBeVisible();
    await nameInput.fill('Bram Shield');
    await nameInput.blur();
    await saveActiveCharacter(page);

    // Switch to Initiative Tracker tab and add the Party PC
    await page.getByRole('button', { name: /Initiative Tracker/i }).click();
    await page.getByRole('button', { name: /Add Party \(1\)/i }).click();
    await expect(page.getByText('Bram Shield').first()).toBeVisible();

    // Add 2 custom monsters: Goblin Mage (30 HP, AC 13) and Orc Brute (40 HP, AC 14)
    await page.getByRole('button', { name: 'Custom NPC', exact: true }).click();
    await page.getByPlaceholder('e.g. Goblin, Owlbear...').fill('Goblin Mage');
    await page.getByLabel('Custom NPC HP').fill('30');
    await page.getByLabel('Custom NPC AC').fill('13');
    await page.getByRole('button', { name: 'Add', exact: true }).click();

    await page.getByPlaceholder('e.g. Goblin, Owlbear...').fill('Orc Brute');
    await page.getByLabel('Custom NPC HP').fill('40');
    await page.getByLabel('Custom NPC AC').fill('14');
    await page.getByRole('button', { name: 'Add', exact: true }).click();

    await expect(page.getByText('Goblin Mage').first()).toBeVisible();
    await expect(page.getByText('Orc Brute').first()).toBeVisible();

    // Toggle Prone condition via + Cond popover and toggle Conc on Goblin Mage
    await page.getByRole('button', { name: 'Toggle conditions for Goblin Mage' }).click();
    await page.getByRole('button', { name: 'Prone', exact: true }).click();
    await page.getByRole('button', { name: 'Done', exact: true }).click();
    await expect(page.getByText('Prone').first()).toBeVisible();

    const concBtn = page.getByRole('button', { name: 'Toggle concentration for Goblin Mage' });
    await concBtn.click();
    await expect(concBtn).toHaveAttribute('aria-pressed', 'true');

    // Open AoE / Group Damage modal, enter 28 damage, keep Goblin Mage Full and set Orc Brute Half
    await page.getByRole('button', { name: 'AoE / Group Damage' }).click();
    const aoeDialog = page.getByRole('dialog', { name: 'AoE / Group Damage' });
    await expect(aoeDialog).toBeVisible();
    await aoeDialog.getByLabel('AoE Amount').fill('28');
    await aoeDialog
      .getByRole('group', { name: 'Multiplier for Orc Brute' })
      .getByRole('button', { name: 'Half', exact: true })
      .click();
    await aoeDialog.getByRole('button', { name: /Apply Damage \(2\)/i }).click();

    // Verify Goblin Mage took 28 dmg (30 -> 2) and triggered Conc Save DC 14 prompt
    const concPrompt = page.getByRole('status', {
      name: 'Concentration save reminder for Goblin Mage',
    });
    await expect(concPrompt).toBeVisible();
    await expect(concPrompt).toContainText('Conc Save DC 14');

    // Resolve via Drop Conc -> prompt disappears and Conc toggles off
    await concPrompt.getByRole('button', { name: 'Drop Conc', exact: true }).click();
    await expect(concPrompt).toBeHidden();
    await expect(concBtn).toHaveAttribute('aria-pressed', 'false');

    // Verify Orc Brute took half damage (40 -> 26)
    await expect(page.getByText('26').first()).toBeVisible();

    // Save Current Monsters as Encounter Preset "Cave Ambush"
    await page.getByRole('button', { name: 'Save Current as Preset' }).click();
    await page.getByLabel('Preset name for current encounter').fill('Cave Ambush');
    await page.getByRole('button', { name: 'Save Preset', exact: true }).click();
    await expect(page.getByText('Cave Ambush')).toBeVisible();

    // Duplicate Goblin Mage -> creates Goblin Mage 2, then reload preset via Replace Monsters
    await page.getByRole('button', { name: 'Close encounter presets' }).click();
    await page.getByRole('button', { name: 'Duplicate Goblin Mage' }).click();
    await expect(page.getByText('Goblin Mage 2')).toBeVisible();

    await page.getByRole('button', { name: /Presets/i }).click();
    await page.getByRole('button', { name: 'Replace Monsters', exact: true }).click();

    // Party PC Bram Shield remains intact, duplicate Goblin Mage 2 is cleared, and fresh monsters return
    await expect(page.getByText('Bram Shield').first()).toBeVisible();
    await expect(page.getByText('Goblin Mage 2')).toBeHidden();
    await expect(page.getByText('Goblin Mage').first()).toBeVisible();
    await expect(page.getByText('Orc Brute').first()).toBeVisible();
  });

  test('9. Mobile 375x812 responsive layout: zero horizontal overflow across Edit Mode, Play Mode, Stat Block & Initiative AoE Modal', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.route(/supabase\.(co|in)/i, (route) => route.abort());

    const assertNoHorizontalOverflow = async (label: string) => {
      const metrics = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(
        metrics.scrollWidth,
        `Horizontal overflow detected in ${label}: scrollWidth=${metrics.scrollWidth} > innerWidth=${metrics.innerWidth}`
      ).toBeLessThanOrEqual(metrics.innerWidth + 1);
    };

    // 1. Boot cleanly at 375x812
    await page.goto('/');
    const standaloneBtn = page.getByRole('button', { name: /^Standalone/i });
    await expect(standaloneBtn).toBeVisible({ timeout: 15_000 });
    await assertNoHorizontalOverflow('Campaigns Hub boot');

    // 2. Standalone Edit Mode (2024 Druid Lv 2 + Notes & RP + Homebrew expanded + Beast Known Form)
    await standaloneBtn.click();
    await page
      .getByRole('group', { name: 'Character sheet mode' })
      .getByRole('button', { name: /^Edit$/i })
      .click();
    await expect(page.getByPlaceholder('Character name')).toBeVisible();
    await page.getByRole('button', { name: '2024', exact: true }).click();
    await page.getByLabel('Class 1', { exact: true }).selectOption('druid-xphb');
    await page.getByLabel('Increase Class 1 level').click();

    // Expand Notes & RP and Custom & Homebrew inside Edit Mode
    await page.getByRole('button', { name: /Notes & RP/i }).click();
    await page.getByRole('button', { name: /Custom & Homebrew/i }).click();
    await assertNoHorizontalOverflow('Edit Mode (Notes & RP + Homebrew expanded)');

    // Add a Wild Shape Known Form (Wolf) so we can open its stat block in Play Mode
    await page.getByRole('button', { name: 'Add Beast Form' }).click();
    await page.getByPlaceholder(/Search eligible Beasts/i).fill('Wolf');
    await page.getByRole('button', { name: /^Wolf\b/i }).first().click();

    // 3. Play Mode: Vitals, Combat, Spells & Beast Stat Block
    await page
      .getByRole('group', { name: 'Character sheet mode' })
      .getByRole('button', { name: /^Play$/i })
      .click();
    await assertNoHorizontalOverflow('Play Mode Combat & Vitals');

    // Open Play Mode Share popover at 375x812 and verify zero horizontal overflow
    await page.getByRole('button', { name: /^Share/i }).click();
    await expect(page.getByRole('button', { name: /Copy Direct Link/i })).toBeVisible();
    await assertNoHorizontalOverflow('Play Mode Share Popover');
    await page.keyboard.press('Escape');

    // Open Beast Stat Block inside Play Mode
    await page.getByRole('button', { name: 'Stat Block', exact: true }).first().click();
    await expect(page.getByText(/Pack Tactics|Bite/i).first()).toBeVisible();
    await assertNoHorizontalOverflow('Play Mode Beast Stat Block');

    // Switch to Spellcasting tab and verify Skills & Proficiencies rail stays stacked & visible without a Skills tab
    const mobilePlayTabs = page.getByRole('navigation', { name: 'Character sheet tabs' });
    await expect(mobilePlayTabs.getByRole('button', { name: /Skills/i })).toHaveCount(0);
    await mobilePlayTabs.getByRole('button', { name: /^Spellcasting/i }).click();
    const mobileMechanicsRail = page.getByRole('complementary', {
      name: 'Abilities, saves, and skills',
    });
    await expect(mobileMechanicsRail).toBeVisible();
    await expect(mobileMechanicsRail.getByRole('heading', { name: 'Saving Throws' })).toBeVisible();
    await expect(mobileMechanicsRail.getByRole('heading', { name: 'Skills (18)' })).toBeVisible();
    await expect(mobileMechanicsRail.getByRole('heading', { name: 'Passive Senses' })).toBeVisible();
    await expect(
      mobileMechanicsRail.getByRole('heading', { name: 'Proficiencies & Senses' })
    ).toBeVisible();
    await assertNoHorizontalOverflow('Play Mode Spellcasting');

    // Verify narrow-only Collapse/Expand toggle works cleanly on 375x812
    const collapseRailBtn = mobileMechanicsRail.getByRole('button', { name: /Collapse/i });
    await expect(collapseRailBtn).toBeVisible();
    await collapseRailBtn.click();
    await expect(mobileMechanicsRail.getByRole('heading', { name: 'Skills (18)' })).toBeHidden();
    await assertNoHorizontalOverflow('Play Mode 375px Rail Collapsed');

    // Verify embedded / Obsidian main-tab width (820x900): 2-column side-by-side Folio layout with zero overflow
    await page.setViewportSize({ width: 820, height: 900 });
    // Rail always renders fully open at >= md even if collapsed while narrow
    await expect(mobileMechanicsRail.getByRole('heading', { name: 'Skills (18)' })).toBeVisible();
    await expect(mobileMechanicsRail.getByRole('heading', { name: 'Saving Throws' })).toBeVisible();
    await expect(
      mobileMechanicsRail.getByRole('heading', { name: 'Proficiencies & Senses' })
    ).toBeVisible();
    await expect(mobileMechanicsRail.getByRole('button', { name: /Expand|Collapse/i })).toBeHidden();

    const railBox = await mobileMechanicsRail.boundingBox();
    const tabsBox = await mobilePlayTabs.boundingBox();
    const sheetCardBox = await page.locator('.sheet-print-root').boundingBox();
    expect(railBox).not.toBeNull();
    expect(tabsBox).not.toBeNull();
    expect(sheetCardBox).not.toBeNull();
    expect(railBox!.x + railBox!.width).toBeLessThanOrEqual(tabsBox!.x + 2);
    // Vertical divider on stretched left rail extends all the way to the bottom of the sheet card
    expect(
      Math.abs(railBox!.y + railBox!.height - (sheetCardBox!.y + sheetCardBox!.height))
    ).toBeLessThanOrEqual(2);

    const obsidianMetrics = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    expect(obsidianMetrics.scrollWidth).toBeLessThanOrEqual(obsidianMetrics.clientWidth);

    // Restore 375x812 viewport and re-expand rail before Campaign Initiative mobile checks
    await page.setViewportSize({ width: 375, height: 812 });
    const expandRailBtn = mobileMechanicsRail.getByRole('button', { name: /Expand/i });
    await expect(expandRailBtn).toBeVisible();
    await expandRailBtn.click();
    await expect(mobileMechanicsRail.getByRole('heading', { name: 'Skills (18)' })).toBeVisible();

    // 4. Campaign Initiative Tracker + AoE Modal viewport containment
    await saveActiveCharacter(page);
    await page.getByRole('button', { name: /^Campaigns/i }).click();
    const campaignInput = page.getByPlaceholder(/Curse of Strahd/i);
    await expect(campaignInput).toBeVisible();
    await campaignInput.fill('Mobile Table Test');
    await page.getByRole('button', { name: 'Create', exact: true }).click();

    await page.getByRole('button', { name: /Initiative Tracker/i }).click();
    await page.getByRole('button', { name: 'Custom NPC', exact: true }).click();
    await page.getByPlaceholder('e.g. Goblin, Owlbear...').fill('Bandit Captain');
    await page.getByLabel('Custom NPC HP').fill('35');
    await page.getByLabel('Custom NPC AC').fill('15');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await assertNoHorizontalOverflow('Initiative Tracker with combatant');

    // Open AoE / Group Damage modal and verify buttons stay inside 375x812 viewport
    await page.getByRole('button', { name: 'AoE / Group Damage' }).click();
    const aoeDialog = page.getByRole('dialog', { name: 'AoE / Group Damage' });
    await expect(aoeDialog).toBeVisible();
    await assertNoHorizontalOverflow('Initiative Tracker AoE Modal');

    const applyBtn = aoeDialog.getByRole('button', { name: /Apply Damage/i });
    const cancelBtn = aoeDialog.getByRole('button', { name: 'Cancel', exact: true });
    const applyBox = await applyBtn.boundingBox();
    const cancelBox = await cancelBtn.boundingBox();
    expect(applyBox).not.toBeNull();
    expect(cancelBox).not.toBeNull();
    expect(applyBox!.x).toBeGreaterThanOrEqual(0);
    expect(applyBox!.x + applyBox!.width).toBeLessThanOrEqual(375);
    expect(applyBox!.y + applyBox!.height).toBeLessThanOrEqual(812);
    expect(cancelBox!.x).toBeGreaterThanOrEqual(0);
    expect(cancelBox!.y + cancelBox!.height).toBeLessThanOrEqual(812);
  });

  test('10. Print / Save-to-PDF (@media print): hides interactive chrome, renders print banner & full sheet with ink-friendly colors', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 816, height: 1056 });
    await stubOfflineAndOpenStandalone(page, 'edit');

    // Build a 2024 Wizard Lv 1 with a note so Combat, Skills, Spellcasting, Notes & Features all populate
    await page.getByPlaceholder('Character name').fill('Elara Quill');
    await page.getByRole('button', { name: '2024', exact: true }).click();
    await page.getByLabel('Class 1', { exact: true }).selectOption('wizard-xphb');

    // Add a Session Scratchpad note via Edit Mode Notes & RP
    await page.getByRole('button', { name: /Notes & RP/i }).click();
    const scratchpad = page.getByLabel('Session Scratchpad');
    await scratchpad.fill('Met the Archmage in Waterdeep.');
    await scratchpad.blur();

    // Switch to Play Mode (starts on Combat tab) and confirm Print / PDF button is visible on screen
    await page
      .getByRole('group', { name: 'Character sheet mode' })
      .getByRole('button', { name: /^Play$/i })
      .click();
    const printBtn = page.getByRole('button', { name: /Print \/ PDF/i });
    await expect(printBtn).toBeVisible();

    // Trigger beforeprint (expands all Play Mode tabs for printing) + emulate print media and time the transition
    const printStartMs = Date.now();
    await page.evaluate(() => {
      window.dispatchEvent(new Event('beforeprint'));
    });
    await page.emulateMedia({ media: 'print' });
    // Force a full layout/style flush in print media to measure end-to-end readiness
    await page.evaluate(() => document.body.getBoundingClientRect().height);
    const printRenderMs = Date.now() - printStartMs;
    expect(printRenderMs).toBeLessThan(2000);

    // Interactive chrome must be hidden in print
    await expect(page.locator('header').filter({ hasText: 'Session Zero' })).toBeHidden();
    await expect(printBtn).toBeHidden();
    await expect(page.getByRole('button', { name: /Short Rest/i })).toBeHidden();
    await expect(page.getByRole('button', { name: /Long Rest/i })).toBeHidden();
    await expect(page.getByLabel('Damage or Heal amount')).toBeHidden();
    await expect(page.getByRole('navigation', { name: 'Character sheet tabs' })).toBeHidden();

    // Print-only Character Banner must be visible with character metadata
    const printHeader = page.getByRole('region', { name: 'Printable character header' });
    await expect(printHeader).toBeVisible();
    await expect(printHeader).toContainText('Elara Quill');
    await expect(printHeader).toContainText('Wizard 1');
    await expect(printHeader).toContainText('2024 Rules');

    // Full sheet sections must all render simultaneously with zero duplication or collapsed Skills & Proficiencies
    await expect(page.getByText('Armor Class').first()).toBeVisible();
    await expect(page.getByText('Death Saves').first()).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Skills & Proficiencies' })).toHaveCount(1);
    await expect(page.getByRole('heading', { name: 'Skills (18)' })).toHaveCount(1);
    await expect(page.getByRole('heading', { name: 'Skills (18)' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Saving Throws' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Proficiencies & Senses' })).toBeVisible();
    await expect(page.getByRole('button', { name: /Collapse|Expand/i })).toBeHidden();
    await expect(page.getByRole('heading', { name: /Spellcasting/i }).first()).toBeVisible();
    await expect(page.locator('#rp-session-scratchpad')).toBeHidden();
    await expect(
      page.locator('.whitespace-pre-wrap', { hasText: 'Met the Archmage in Waterdeep.' })
    ).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Features', exact: true })).toBeVisible();

    // Verify ink-friendly white canvas, zero dark container backgrounds, readable section dividers & fast block layout
    await expect(page.locator('html')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    await expect(page.locator('#root')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    await expect(page.locator('.print-app-shell')).toHaveCSS(
      'background-color',
      'rgb(255, 255, 255)'
    );
    await expect(page.locator('.print-app-shell')).toHaveCSS('display', 'block');
    await expect(page.locator('.sheet-print-root')).toHaveCSS(
      'background-color',
      'rgb(255, 255, 255)'
    );
    await expect(page.locator('.sheet-print-root')).toHaveCSS('display', 'block');
    await expect(
      page.locator('header[aria-label="Printable character header"] h1')
    ).toHaveCSS('color', 'rgb(17, 17, 17)');

    const printMetrics = await page.evaluate(() => {
      const parseRgba = (color: string): [number, number, number, number] | null => {
        const m = color.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/);
        if (!m) return null;
        return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : Number(m[4])];
      };
      const isWhiteOrTransparent = (color: string) => {
        if (color === 'transparent') return true;
        const rgba = parseRgba(color);
        if (!rgba) return false;
        const [r, g, b, a] = rgba;
        return a === 0 || (r >= 245 && g >= 245 && b >= 245);
      };

      const htmlStyle = window.getComputedStyle(document.documentElement);
      const bodyStyle = window.getComputedStyle(document.body);
      const rootEl = document.getElementById('root');
      const rootStyle = rootEl ? window.getComputedStyle(rootEl) : null;
      const appShell = document.querySelector('.print-app-shell');
      const appShellStyle = appShell ? window.getComputedStyle(appShell) : null;
      const sheetRoot = document.querySelector('.sheet-print-root');
      const sheetRootStyle = sheetRoot ? window.getComputedStyle(sheetRoot) : null;

      // Scan every visible element in the print tree for dark backgrounds (excluding tiny explicit .print-pip-filled dots)
      const darkBackgroundOffenders: Array<{ tag: string; cls: string; bg: string }> = [];
      const allElements = document.querySelectorAll('body *');
      for (const el of allElements) {
        if (!(el instanceof HTMLElement)) continue;
        if (el.classList.contains('print-pip-filled')) continue;
        const cs = window.getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden') continue;
        const rect = el.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) continue;
        const rgba = parseRgba(cs.backgroundColor);
        if (rgba && rgba[3] > 0.05) {
          const [r, g, b] = rgba;
          // Any visible non-white/non-light background (e.g. rgb(0,0,0), rgb(9,9,11), rgb(24,24,27)) is a failure
          if (r < 220 || g < 220 || b < 220) {
            darkBackgroundOffenders.push({
              tag: el.tagName,
              cls: el.className.toString().slice(0, 80),
              bg: cs.backgroundColor,
            });
          }
        }
      }

      // Inspect section divider headers (COMBAT, SKILLS & PROFICIENCIES, etc.)
      const sectionDividers = Array.from(document.querySelectorAll('.print-section-heading')).map(
        (el) => {
          const h2 = el.querySelector('h2');
          const rule = el.querySelector('.print-section-rule');
          const elStyle = window.getComputedStyle(el);
          const h2Style = h2 ? window.getComputedStyle(h2) : null;
          const ruleStyle = rule ? window.getComputedStyle(rule) : null;
          return {
            title: h2?.textContent?.trim() ?? '',
            bgOk: isWhiteOrTransparent(elStyle.backgroundColor),
            textColor: h2Style?.color ?? '',
            ruleBgOk: ruleStyle ? isWhiteOrTransparent(ruleStyle.backgroundColor) : false,
            ruleBorderTop: ruleStyle?.borderTopColor ?? '',
          };
        }
      );

      const heading = document.querySelector(
        'header[aria-label="Printable character header"] h1'
      );
      const headingColor = heading ? window.getComputedStyle(heading).color : '';

      return {
        htmlBg: htmlStyle.backgroundColor,
        bodyBg: bodyStyle.backgroundColor,
        rootBg: rootStyle?.backgroundColor ?? '',
        appShellBg: appShellStyle?.backgroundColor ?? '',
        appShellDisplay: appShellStyle?.display ?? '',
        sheetRootBg: sheetRootStyle?.backgroundColor ?? '',
        sheetRootDisplay: sheetRootStyle?.display ?? '',
        headingColor,
        darkBackgroundOffenders,
        sectionDividers,
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        scrollHeight: document.documentElement.scrollHeight,
      };
    });

    expect(printMetrics.htmlBg).toBe('rgb(255, 255, 255)');
    expect(printMetrics.bodyBg).toBe('rgb(255, 255, 255)');
    expect(printMetrics.rootBg).toBe('rgb(255, 255, 255)');
    expect(printMetrics.appShellBg).toBe('rgb(255, 255, 255)');
    expect(printMetrics.appShellDisplay).toBe('block');
    expect(printMetrics.sheetRootBg).toBe('rgb(255, 255, 255)');
    expect(printMetrics.sheetRootDisplay).toBe('block');
    expect(printMetrics.headingColor).toBe('rgb(17, 17, 17)');
    expect(printMetrics.darkBackgroundOffenders).toEqual([]);
    expect(printMetrics.sectionDividers.length).toBeGreaterThanOrEqual(4);
    for (const divider of printMetrics.sectionDividers) {
      expect(divider.bgOk).toBe(true);
      expect(divider.textColor).toBe('rgb(34, 34, 34)');
      expect(divider.ruleBgOk).toBe(true);
      expect(divider.ruleBorderTop).toBe('rgb(153, 153, 153)');
    }
    expect(printMetrics.scrollWidth).toBeLessThanOrEqual(printMetrics.innerWidth + 1);
    // Compact layout: a Lv 1 Wizard sheet should fit comfortably within 2-4 Letter pages (~960px printable height/page)
    expect(printMetrics.scrollHeight).toBeGreaterThan(800);
    expect(printMetrics.scrollHeight).toBeLessThan(4000);

    // Restore screen media & afterprint cleanly
    await page.emulateMedia({ media: 'screen' });
    await page.evaluate(() => {
      window.dispatchEvent(new Event('afterprint'));
    });
    await expect(printBtn).toBeVisible();
    await expect(printHeader).toBeHidden();

    // Switch to Obsidian Dark Mode, verify tokens/grain/button contrast, and verify @media print STILL prints pure white ink-on-paper
    await page.getByRole('button', { name: 'Switch to dark mode' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

    // Toggle Heroic Inspiration active so both solid-ink (Level Up) and solid-accent (Heroic Inspiration) buttons are checked
    const inspirationBtn = page.getByRole('button', { name: 'Heroic Inspiration' });
    await inspirationBtn.click();

    await expect
      .poll(() =>
        page.evaluate(() => {
          const rootStyle = window.getComputedStyle(document.documentElement);
          return {
            desk: rootStyle.getPropertyValue('--folio-desk').trim().toLowerCase(),
            paper: rootStyle.getPropertyValue('--folio-paper').trim().toLowerCase(),
            ink: rootStyle.getPropertyValue('--folio-ink').trim().toLowerCase(),
            accent: rootStyle.getPropertyValue('--folio-accent').trim().toLowerCase(),
            brass: rootStyle.getPropertyValue('--folio-brass').trim().toLowerCase(),
          };
        })
      )
      .toEqual({
        desk: '#161616',
        paper: '#1c1c1c',
        ink: '#dadada',
        accent: '#fb464c',
        brass: '#e9973f',
      });

    // Use Playwright auto-retrying toHaveCSS assertions so Tailwind transition-colors (150ms) settle cleanly on CI
    await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(22, 22, 22)');
    await expect(page.locator('.folio-grain')).toHaveCSS('opacity', '0');

    const levelUpBtn = page.getByRole('button', { name: 'Level Up' });
    await expect(levelUpBtn).toHaveCSS('background-color', 'rgb(218, 218, 218)');
    await expect(levelUpBtn).toHaveCSS('color', 'rgb(28, 28, 28)');

    await expect(inspirationBtn).toHaveCSS('background-color', 'rgb(251, 70, 76)');
    await expect(inspirationBtn).toHaveCSS('color', 'rgb(28, 28, 28)');

    // Open Level-Up modal in Dark Mode and verify elevated dark charcoal surface (#282828)
    await levelUpBtn.click();
    const levelUpDialog = page.getByRole('dialog', { name: /Level Up/i });
    await expect(levelUpDialog).toBeVisible();
    await expect(levelUpDialog).toHaveCSS('background-color', 'rgb(40, 40, 40)');
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(levelUpDialog).toBeHidden();

    // Verify Edit Mode active ruleset segment ('2024') has dark #1C1C1C text on #DADADA fill in Dark Mode
    await page
      .getByRole('group', { name: 'Character sheet mode' })
      .getByRole('button', { name: /^Edit$/i })
      .click();
    const ruleset2024Btn = page.getByRole('button', { name: '2024', exact: true });
    await expect(ruleset2024Btn).toHaveCSS('background-color', 'rgb(218, 218, 218)');
    await expect(ruleset2024Btn).toHaveCSS('color', 'rgb(28, 28, 28)');
    await page
      .getByRole('group', { name: 'Character sheet mode' })
      .getByRole('button', { name: /^Play$/i })
      .click();

    await page.evaluate(() => {
      window.dispatchEvent(new Event('beforeprint'));
    });
    await page.emulateMedia({ media: 'print' });

    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(page.locator('html')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    await expect(page.locator('.print-app-shell')).toHaveCSS(
      'background-color',
      'rgb(255, 255, 255)'
    );
    await expect(page.locator('.sheet-print-root')).toHaveCSS(
      'background-color',
      'rgb(255, 255, 255)'
    );

    await expect
      .poll(() =>
        page.evaluate(() => {
          const parseRgba = (color: string): [number, number, number, number] | null => {
            const m = color.match(
              /rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/
            );
            if (!m) return null;
            return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : Number(m[4])];
          };
          const darkOffenders: string[] = [];
          for (const el of document.querySelectorAll('body *')) {
            if (!(el instanceof HTMLElement)) continue;
            if (el.classList.contains('print-pip-filled')) continue;
            const cs = window.getComputedStyle(el);
            if (cs.display === 'none' || cs.visibility === 'hidden') continue;
            const rect = el.getBoundingClientRect();
            if (rect.width === 0 || rect.height === 0) continue;
            const rgba = parseRgba(cs.backgroundColor);
            if (rgba && rgba[3] > 0.05 && (rgba[0] < 220 || rgba[1] < 220 || rgba[2] < 220)) {
              darkOffenders.push(`${el.tagName}:${cs.backgroundColor}`);
            }
          }
          return darkOffenders;
        })
      )
      .toEqual([]);

    // Restore screen media, verify dark theme survives page.reload(), and toggle cleanly back to light
    await page.emulateMedia({ media: 'screen' });
    await page.evaluate(() => {
      window.dispatchEvent(new Event('afterprint'));
    });

    // Save character so beforeunload doesn't prompt, reload, and verify dark theme persists
    const saveBtn = page.getByRole('button', { name: /^Save$/i });
    if (await saveBtn.isVisible().catch(() => false)) {
      await saveBtn.click();
      await expect(page.getByRole('button', { name: /^Saved$/i })).toBeVisible({ timeout: 10_000 });
    }
    await page.reload();
    await expect(page.getByRole('button', { name: 'Switch to light mode' })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

    await page.getByRole('button', { name: 'Switch to light mode' }).click();
    await expect(page.getByRole('button', { name: 'Switch to dark mode' })).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  });

  test('11. Full Campaign Backup Export & Import preserves Encounter Presets and Shared Data across reload', async ({
    page,
  }) => {
    await page.route(/supabase\.(co|in)/i, (route) => route.abort());
    await page.goto('/');

    // Create a fresh campaign directly from CampaignHub (non-blocking first paint)
    const campaignInput = page.getByPlaceholder(/Curse of Strahd/i);
    await expect(campaignInput).toBeVisible({ timeout: 15_000 });
    await campaignInput.fill('Backup Fortress');
    await page.getByRole('button', { name: 'Create', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Backup Fortress' })).toBeVisible({
      timeout: 15_000,
    });

    // 1. Add an Encounter Preset via Initiative Tracker
    await page.getByRole('button', { name: /Initiative Tracker/i }).click();
    await page.getByRole('button', { name: 'Custom NPC', exact: true }).click();
    await page.getByPlaceholder('e.g. Goblin, Owlbear...').fill('Town Guard');
    await page.getByLabel('Custom NPC HP').fill('18');
    await page.getByLabel('Custom NPC AC').fill('16');
    await page.getByRole('button', { name: 'Add', exact: true }).click();

    await page.getByRole('button', { name: 'Save Current as Preset' }).click();
    await page.getByLabel('Preset name for current encounter').fill('Guard Patrol');
    await page.getByRole('button', { name: 'Save Preset', exact: true }).click();
    await expect(page.getByText('Guard Patrol')).toBeVisible();

    // 2. Add DM Screen notes in Shared Hub
    await page.getByRole('button', { name: /Shared Hub/i }).click();
    await page.getByRole('button', { name: /DM Screen/i }).click();
    const notesBox = page.getByPlaceholder(/Secret plot twists/i);
    await expect(notesBox).toBeVisible();
    await notesBox.fill('Secret entrance behind the waterfall.');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText('Saved').first()).toBeVisible();

    // 3. Export Campaign JSON from Campaign Settings
    await page.getByRole('button', { name: /^Settings$/i }).click();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /Export Campaign JSON/i }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/^backup-fortress-backup-\d{4}-\d{2}-\d{2}\.json$/);
    const downloadedPath = await download.path();
    expect(downloadedPath).toBeTruthy();

    // 4. Return to CampaignHub and import the backup as a new campaign
    await page.getByRole('button', { name: 'Campaigns', exact: true }).click();
    const importInput = page.locator('input[aria-label="Import campaign backup JSON file"]');
    await importInput.setInputFiles(downloadedPath!);

    const importDialog = page.getByRole('dialog', { name: /Import Campaign Backup/i });
    await expect(importDialog).toBeVisible();
    await expect(importDialog).toContainText('Encounter Presets');
    await importDialog.getByLabel('Campaign Name').fill('Backup Fortress Restored');
    await importDialog.getByRole('button', { name: 'Import Campaign', exact: true }).click();

    // 5. Verify imported campaign opens, then reload and confirm deep-link + preset & shared data persist
    await expect(page.getByRole('heading', { name: 'Backup Fortress Restored' })).toBeVisible();
    await expect(page).toHaveURL(/\/campaign\/[^/]+$/);
    await page.reload();

    // URL deep linking lands directly back on the imported campaign after reload
    await expect(page.getByRole('heading', { name: 'Backup Fortress Restored' })).toBeVisible({
      timeout: 15_000,
    });

    // Verify Encounter Preset survived import + reload
    await page.getByRole('button', { name: /Initiative Tracker/i }).click();
    await page.getByRole('button', { name: /Presets/i }).click();
    await expect(page.getByText('Guard Patrol')).toBeVisible();

    // Verify DM Screen note survived import + reload
    await page.getByRole('button', { name: /Shared Hub/i }).click();
    await page.getByRole('button', { name: /DM Screen/i }).click();
    await expect(page.getByPlaceholder(/Secret plot twists/i)).toHaveValue(
      'Secret entrance behind the waterfall.'
    );
  });

  test('12. Player-Safe Initiative View: Bloodied health band, redacted monster HP/AC/notes, hidden foe masked & zero 375px overflow', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.route(/supabase\.(co|in)/i, (route) => route.abort());
    await page.goto('/');

    // Create a campaign and add 1 Party PC
    const campaignInput = page.getByPlaceholder(/Curse of Strahd/i);
    await expect(campaignInput).toBeVisible({ timeout: 15_000 });
    await campaignInput.fill('Fog of War Cavern');
    await page.getByRole('button', { name: 'Create', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Fog of War Cavern' })).toBeVisible({
      timeout: 15_000,
    });

    await page.getByRole('button', { name: /New Character/i }).click();
    const nameInput = page.getByPlaceholder('Character name');
    await expect(nameInput).toBeVisible({ timeout: 20_000 });
    await nameInput.fill('Bram Shield');
    await nameInput.blur();
    await saveActiveCharacter(page);

    // Open Initiative Tracker -> Add Party + 2 Custom NPCs (Owlbear & Shadow Assassin)
    await page.getByRole('button', { name: /Initiative Tracker/i }).click();
    await page.getByRole('button', { name: /Add Party/i }).click();
    await page.getByRole('button', { name: 'Custom NPC', exact: true }).click();

    await page.getByPlaceholder('e.g. Goblin, Owlbear...').fill('Owlbear');
    await page.getByLabel('Custom NPC HP').fill('40');
    await page.getByLabel('Custom NPC AC').fill('13');
    await page.getByRole('button', { name: 'Add', exact: true }).click();

    await page.getByPlaceholder('e.g. Goblin, Owlbear...').fill('Shadow Assassin');
    await page.getByLabel('Custom NPC HP').fill('78');
    await page.getByLabel('Custom NPC AC').fill('15');
    await page.getByRole('button', { name: 'Add', exact: true }).click();

    await expect(page.getByText('Owlbear').first()).toBeVisible();
    await expect(page.getByText('Shadow Assassin').first()).toBeVisible();

    // Damage Owlbear by 22 HP (40 -> 18, <= 50% -> Bloodied) via AoE Modal
    await page.getByRole('button', { name: 'AoE / Group Damage' }).click();
    const aoeDialog = page.getByRole('dialog', { name: 'AoE / Group Damage' });
    await expect(aoeDialog).toBeVisible();
    await aoeDialog.getByRole('button', { name: 'Clear', exact: true }).click();
    await aoeDialog.getByRole('checkbox', { name: 'Select Owlbear' }).check();
    await aoeDialog.getByLabel('AoE Amount').fill('22');
    await aoeDialog.getByRole('button', { name: /Apply Damage \(1\)/i }).click();

    // Add DM Notes to Owlbear and mark Shadow Assassin as Hidden
    const owlbearRow = page
      .getByRole('listitem')
      .filter({ hasText: 'Owlbear' })
      .filter({ has: page.getByPlaceholder('Notes...') })
      .first();
    const owlbearNoteInput = owlbearRow.getByPlaceholder('Notes...');
    await owlbearNoteInput.fill('Secret DM note: vulnerable to silver');
    await owlbearNoteInput.blur();

    const hideAssassinBtn = page.getByRole('button', {
      name: 'Toggle visibility for Shadow Assassin',
    });
    await hideAssassinBtn.click();
    await expect(hideAssassinBtn).toHaveAttribute('aria-pressed', 'true');

    // Toggle Player Preview
    await page.getByRole('button', { name: /Player Preview/i }).click();
    await expect(page.getByText('Previewing Player View')).toBeVisible();

    const playerList = page.getByRole('list', { name: 'Player initiative turn order' });
    await expect(playerList).toBeVisible();

    // Owlbear is visible with Bloodied status
    await expect(playerList).toContainText('Owlbear');
    await expect(playerList).toContainText('Bloodied');
    await expect(playerList).toContainText('Bram Shield');

    // Privacy check: exact monster HP (18/40), AC 13, DM notes, and Hidden Shadow Assassin MUST NOT exist in DOM
    const playerDomText = (await playerList.textContent()) ?? '';
    expect(playerDomText).not.toContain('Shadow Assassin');
    expect(playerDomText).not.toContain('Secret DM note');
    expect(playerDomText).not.toContain('vulnerable to silver');
    expect(playerDomText).not.toContain('AC 13');
    expect(playerDomText).not.toContain('18/40');
    expect(playerDomText).not.toContain('/40');

    // Zero horizontal overflow at 375x812 in Player View
    const metrics = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.innerWidth + 1);

    // Exit Player Preview back to DM View cleanly
    await page.getByRole('button', { name: 'Back to DM View', exact: true }).click();
    await expect(page.getByText('Shadow Assassin').first()).toBeVisible();
  });

  test('13. Guided Level-Up Modal: 2024 Wizard Lv 1 -> 2 with manual physical HP roll, 2 new spells, 375px overflow check & reload persistence', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await stubOfflineAndOpenStandalone(page, 'edit');

    // Create a fresh 2024 Level 1 Wizard
    await page.getByRole('button', { name: /^New$/i }).click();
    await page.getByRole('button', { name: '2024', exact: true }).click();
    const nameInput = page.getByPlaceholder('Character name');
    await nameInput.fill('Talia Vance');
    await nameInput.blur();
    await page.getByLabel('Class 1', { exact: true }).selectOption('wizard-xphb');
    await saveActiveCharacter(page);

    // Open Guided Level-Up Modal from BuilderPane
    await page.getByRole('button', { name: 'Level Up', exact: true }).first().click();
    const modal = page.getByRole('dialog', { name: /Level Up/i });
    await expect(modal).toBeVisible();
    await expect(modal).toContainText('Lv 1 → 2');

    // Assert zero horizontal overflow at 375x812 while modal is open
    const metrics = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.innerWidth + 1);

    // Step 1: Enter physical HP roll = 5 (d6) -> advance to next step
    const rollInput = modal.getByLabel('Physical HP roll');
    await rollInput.fill('5');
    await modal.getByRole('button', { name: 'Next', exact: true }).click();

    // Step 2: Features & Choices (Scholar Lv 2) -> advance to Spells step
    await expect(modal).toContainText(/Scholar|Features/i);
    await modal.getByRole('button', { name: 'Next', exact: true }).click();

    // Step 3: Spells & Spellbook -> pick 2 new Wizard Level-Up spells
    await expect(modal).toContainText('Add New Wizard Level-Up Spells');
    const spellSearch = modal.getByPlaceholder(/Search Wizard spells/i);
    await spellSearch.fill('Magic Missile');
    await modal.getByRole('button', { name: 'Add', exact: true }).first().click();

    await spellSearch.fill('Shield');
    await modal.getByRole('button', { name: 'Add', exact: true }).first().click();
    await expect(modal).toContainText('Added 2 / 2 new');

    // Step 4: Review & Apply
    await modal.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(modal).toContainText('1 → 2');
    await expect(modal).toContainText('Magic Missile');
    await expect(modal).toContainText('Shield');
    await modal.getByRole('button', { name: 'Apply Level Up', exact: true }).click();
    await expect(modal).toBeHidden();

    // Save & reload, then verify Level 2, updated Max HP (d6 Lv1=6 + Lv2 roll=5 + 2*CON(+2) = 15), and spells persist
    await saveActiveCharacter(page);
    await page.reload();

    const standaloneBtn = page.getByRole('button', { name: /^Standalone/i });
    await expect(standaloneBtn).toBeVisible({ timeout: 15_000 });
    await standaloneBtn.click();

    await expect(page.getByRole('heading', { name: 'Talia Vance' })).toBeVisible();
    await expect(page.getByText(/Wizard 2/).first()).toBeVisible();
    await expect(page.getByText('/ 15').first()).toBeVisible();

    // Switch to Play Mode -> Spellcasting tab and confirm both spells persisted in the spellbook
    await page
      .getByRole('group', { name: 'Character sheet mode' })
      .getByRole('button', { name: /^Play$/i })
      .click();
    await page
      .getByRole('navigation', { name: 'Character sheet tabs' })
      .getByRole('button', { name: /^Spellcasting/i })
      .click();
    await expect(page.getByText('Magic Missile').first()).toBeVisible();
    await expect(page.getByText('Shield').first()).toBeVisible();
  });

  test('14. URL Deep Linking: character play/edit reload, Back/Forward, 404 recovery & zero nested-route 404 assets', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    const failedAssetResponses: Array<{ url: string; status: number }> = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });
    page.on('response', (res) => {
      const url = res.url();
      // Ignore optional magic-items.json when absent; flag any unexpected 404/5xx on local assets
      if (
        url.startsWith('http://127.0.0.1:') &&
        res.status() >= 400 &&
        !url.endsWith('/data/magic-items.json')
      ) {
        failedAssetResponses.push({ url, status: res.status() });
      }
    });

    await stubOfflineAndOpenStandalone(page, 'edit');

    // 1. Create & save a character in Edit Mode -> URL updates to /character/:id/edit
    const nameInput = page.getByPlaceholder('Character name');
    await nameInput.fill('Lyra Deepwater');
    await nameInput.blur();
    await page.getByLabel('Class 1', { exact: true }).selectOption('wizard-xphb');
    await saveActiveCharacter(page);

    await expect(page).toHaveURL(/\/character\/[^/]+\/edit$/);
    await expect(page).toHaveTitle(/Lyra Deepwater \(Edit\) — Session Zero/);

    // Reload directly on nested /character/:id/edit route -> lands back on Edit Mode with zero 404 assets
    failedAssetResponses.length = 0;
    await page.reload();
    await expect(page).toHaveURL(/\/character\/[^/]+\/edit$/);
    await expect(page.getByPlaceholder('Character name')).toHaveValue('Lyra Deepwater', {
      timeout: 15_000,
    });
    expect(failedAssetResponses).toEqual([]);

    // Switch to Play Mode -> URL updates to /character/:id, Copy Direct Link lives inside Share popover, reload preserves Play Mode
    await page
      .getByRole('group', { name: 'Character sheet mode' })
      .getByRole('button', { name: /^Play$/i })
      .click();
    await expect(page).toHaveURL(/\/character\/[^/]+$/);
    await expect(page).toHaveTitle(/Lyra Deepwater — Session Zero/);
    await expect(page.getByRole('button', { name: /^Copy Link$/i })).toHaveCount(0);
    const charShareBtn = page.getByRole('button', { name: /^Share/i });
    await expect(charShareBtn).toBeVisible();
    await charShareBtn.click();
    await expect(page.getByRole('button', { name: /Copy Direct Link/i })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: /Copy Direct Link/i })).toBeHidden();

    await page.reload();
    await expect(page).toHaveURL(/\/character\/[^/]+$/);
    await expect(page.getByRole('heading', { name: 'Lyra Deepwater' })).toBeVisible({
      timeout: 15_000,
    });

    // 2. Return Home, create a Campaign, open Initiative -> test Browser Back / Forward across views
    await page.getByRole('button', { name: /^Campaigns/i }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page).toHaveTitle('Session Zero');

    const campaignInput = page.getByPlaceholder(/Curse of Strahd/i);
    await expect(campaignInput).toBeVisible();
    await campaignInput.fill('Deep Link Keep');
    await page.getByRole('button', { name: 'Create', exact: true }).click();
    await expect(page).toHaveURL(/\/campaign\/[^/]+$/);
    await expect(page.getByRole('heading', { name: 'Deep Link Keep' })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByRole('button', { name: /^Copy Link$/i })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^Copy Invite Link$/i })).toHaveCount(0);
    const campShareBtn = page.getByRole('button', { name: /^Share$/i });
    await expect(campShareBtn).toBeVisible();
    await campShareBtn.click();
    await expect(page.getByRole('menuitem', { name: /Copy Invite Link/i })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: /Copy Join Code/i })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: /Copy Direct Link/i })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menuitem', { name: /Copy Invite Link/i })).toBeHidden();

    await page.getByRole('button', { name: /Initiative Tracker/i }).click();
    await expect(page).toHaveURL(/\/campaign\/[^/]+\/initiative$/);
    await expect(page).toHaveTitle(/Deep Link Keep · Initiative — Session Zero/);

    // Browser Back: Initiative -> Campaign Party -> Home -> Character Play
    await page.goBack();
    await expect(page).toHaveURL(/\/campaign\/[^/]+$/);
    await expect(page.getByRole('button', { name: 'New Character in Campaign' })).toBeVisible();

    await page.goBack();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('heading', { name: 'Campaigns', exact: true })).toBeVisible();

    await page.goBack();
    await expect(page).toHaveURL(/\/character\/[^/]+$/);
    await expect(page.getByRole('heading', { name: 'Lyra Deepwater' })).toBeVisible();

    // Browser Forward: Character Play -> Home -> Campaign Party -> Initiative
    await page.goForward();
    await expect(page).toHaveURL(/\/$/);
    await page.goForward();
    await expect(page).toHaveURL(/\/campaign\/[^/]+$/);
    await page.goForward();
    await expect(page).toHaveURL(/\/campaign\/[^/]+\/initiative$/);

    // 3. Nonexistent character deep link renders Folio Not Found recovery screen with zero errors
    await page.goto('/character/does-not-exist-999');
    await expect(page.getByRole('heading', { name: 'Character Not Found' })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByText('/character/does-not-exist-999')).toBeVisible();

    await page.getByRole('button', { name: 'Return Home' }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('heading', { name: 'Campaigns', exact: true })).toBeVisible();

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('15. Lazy draft persistence: untouched drafts never auto-save, while real edits auto-save and survive reload', async ({
    page,
  }) => {
    const readSavedCount = () =>
      page.evaluate(() => {
        const raw = window.localStorage.getItem('session-zero.characters.v1');
        if (!raw) return 0;
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed.length : 0;
      });

    await stubOfflineAndOpenStandalone(page, 'edit');

    // Auto-Save is ON by default; pristine draft shows Save (not Saved) and keeps URL at /
    const autoSaveSwitch = page.getByRole('switch', { name: /Auto-Save/i });
    await expect(autoSaveSwitch).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByRole('button', { name: /^Save$/ })).toBeVisible();
    await expect(page.getByText('Draft · Unsaved')).toHaveCount(0);
    await expect(page).toHaveURL(/\/$/);

    // Wait past the 1200ms auto-save debounce with zero edits -> zero characters persisted
    await page.waitForTimeout(1600);
    expect(await readSavedCount()).toBe(0);
    await expect(page.getByRole('button', { name: /^Standalone\s+0$/ })).toBeVisible();

    // Clicking + New on a pristine draft and waiting past debounce -> still zero characters persisted
    await page.getByRole('button', { name: /^New$/i }).click();
    await page.waitForTimeout(1600);
    expect(await readSavedCount()).toBe(0);

    // Toggling Auto-Save OFF -> ON on a pristine draft -> still zero characters persisted
    await autoSaveSwitch.click();
    await expect(autoSaveSwitch).toHaveAttribute('aria-checked', 'false');
    await autoSaveSwitch.click();
    await expect(autoSaveSwitch).toHaveAttribute('aria-checked', 'true');
    await page.waitForTimeout(1600);
    expect(await readSavedCount()).toBe(0);

    // Navigating to Campaigns and opening a new campaign draft without edits does not pollute roster
    await page.getByRole('button', { name: /^Campaigns/i }).click();
    const campaignInput = page.getByPlaceholder(/Curse of Strahd/i);
    await expect(campaignInput).toBeVisible();
    await campaignInput.fill('Clean Roster Keep');
    await page.getByRole('button', { name: 'Create', exact: true }).click();
    await expect(page).toHaveURL(/\/campaign\/[^/]+$/);
    await page.getByRole('button', { name: 'New Character in Campaign' }).click();
    await expect(page.getByPlaceholder('Character name')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('button', { name: /^Save$/ })).toBeVisible();
    // Unpersisted campaign draft does not push a broken /character/:id URL
    await expect(page).toHaveURL(/\/campaign\/[^/]+$/);
    await page.waitForTimeout(1600);
    expect(await readSavedCount()).toBe(0);
    await page.getByRole('button', { name: /Party Roster/i }).click();
    await expect(page.getByRole('button', { name: /Party Roster\s*\(0\)/ })).toBeVisible();

    // Making a real edit on a Standalone draft with Auto-Save ON persists it and upgrades URL via replaceState
    await page.getByRole('button', { name: /^Standalone/i }).click();
    await expect(page.getByPlaceholder('Character name')).toBeVisible({ timeout: 15_000 });
    const nameInput = page.getByPlaceholder('Character name');
    await nameInput.fill('Sera Ironwood');
    await nameInput.blur();
    await page.getByLabel('Class 1', { exact: true }).selectOption('rogue-xphb');

    await expect(page.getByRole('button', { name: /^Saved$/ })).toBeVisible({ timeout: 10_000 });
    await expect(page).toHaveURL(/\/character\/[^/]+\/edit$/);
    expect(await readSavedCount()).toBe(1);
    await expect(page.getByRole('button', { name: /^Standalone\s+1$/ })).toBeVisible();

    // Reloading on the upgraded deep-link restores Sera Ironwood cleanly
    await page.reload();
    await expect(page.getByPlaceholder('Character name')).toHaveValue('Sera Ironwood', {
      timeout: 15_000,
    });
    expect(await readSavedCount()).toBe(1);
  });
});
