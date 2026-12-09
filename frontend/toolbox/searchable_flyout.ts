// Copyright (c) FIRST and other WPILib contributors.

/**
 * @fileoverview A toolbox flyout with a search bar at the top. While there is text in the search
 * bar, only the blocks whose text (or tooltip, if the info button before the search bar is pressed)
 * contains it, ignoring case, are shown, along with the buttons whose text contains it. Labels are
 * hidden while searching. The search is cleared when another category is chosen or the flyout is
 * closed. Whether tooltips are searched is shared by all the flyouts.
 * @author alan@porpoiseful.com (Alan Smith)
 */

import * as Blockly from 'blockly/core';
import InfoCircleOutlinedSvg from '@ant-design/icons-svg/es/asn/InfoCircleOutlined';
import { renderIconDefinitionToSVGElement } from '@ant-design/icons-svg/es/helpers';

/** The height, in pixels, of the search bar. */
const SEARCH_BAR_HEIGHT = 36;

/** The minimum width, in pixels, of the flyout while searching, so the search bar is usable. */
const MIN_WIDTH_WHILE_SEARCHING = 200;

const SEPARATOR_TYPE = 'sep';

const REGISTRATION_NAME = 'mrcSearchableFlyout';

/**
 * The pointer type ('mouse', 'pen', or 'touch') of the last pointerdown, or null if a key has been
 * pressed since then.
 */
let lastPointerType: string | null = null;
document.addEventListener('pointerdown', (e) => lastPointerType = e.pointerType, true);
document.addEventListener('keydown', () => lastPointerType = null, true);

/** The default for whether tooltips are searched. */
export const DEFAULT_SEARCH_TOOLTIPS = false;

/** Whether tooltips are searched, in all the flyouts. */
let searchTooltips = DEFAULT_SEARCH_TOOLTIPS;

/** Called when the user changes whether tooltips are searched, so the setting can be saved. */
let searchTooltipsListener: ((searchTooltips: boolean) => void) | null = null;

/** The flyouts that haven't been disposed. */
const liveFlyouts = new Set<SearchableFlyout>();

/** Sets whether tooltips are searched, for example to the user's saved setting. */
export function setSearchTooltips(value: boolean): void {
  if (value === searchTooltips) {
    return;
  }
  searchTooltips = value;
  liveFlyouts.forEach(flyout => flyout.onSearchTooltipsChanged());
}

/** Sets the function that is called when the user changes whether tooltips are searched. */
export function setSearchTooltipsListener(
    listener: ((searchTooltips: boolean) => void) | null): void {
  searchTooltipsListener = listener;
}

/** A vertical toolbox flyout with a search bar. */
export class SearchableFlyout extends Blockly.VerticalFlyout {
  private searchBar: HTMLDivElement | null = null;
  private searchInput: HTMLInputElement | null = null;
  private tooltipsButton: HTMLButtonElement | null = null;
  private returnEphemeralFocus: Blockly.ReturnEphemeralFocus | null = null;
  private toolboxSelectListener: ((e: Blockly.Events.Abstract) => void) | null = null;

  /** The lowercase search text, or '' if there is no search. */
  private query = '';
  /** The definition last given to show, so it can be shown again when the search changes. */
  private lastFlyoutDef: Blockly.utils.toolbox.FlyoutDefinition | string | null = null;
  /** The name of the toolbox category the flyout was last shown for. */
  private lastCategoryName: string | null = null;
  /** The width of the flyout when it was last shown without a search. */
  private unfilteredWidth = 0;
  /** True while show is running. It hides the flyout first, which shouldn't hide the search bar. */
  private isShowing = false;

  override init(targetWorkspace: Blockly.WorkspaceSvg): void {
    super.init(targetWorkspace);
    this.toolboxSelectListener = (e: Blockly.Events.Abstract) => {
      // Clear the search when the flyout is closed, so it isn't there when the flyout is opened
      // again. Choosing another category is handled in show, so the search isn't applied to the
      // new category's blocks even briefly.
      if (e.type === Blockly.Events.TOOLBOX_ITEM_SELECT && !this.isVisible()) {
        this.setQuery('');
      }
    };
    targetWorkspace.addChangeListener(this.toolboxSelectListener);
    liveFlyouts.add(this);
  }

  override dispose(): void {
    liveFlyouts.delete(this);
    this.releaseFocus();
    if (this.toolboxSelectListener) {
      this.targetWorkspace.removeChangeListener(this.toolboxSelectListener);
      this.toolboxSelectListener = null;
    }
    this.searchBar?.remove();
    this.searchBar = null;
    this.searchInput = null;
    this.tooltipsButton = null;
    super.dispose();
  }

  override show(flyoutDef: Blockly.utils.toolbox.FlyoutDefinition | string): void {
    if (!this.isSearchable()) {
      super.show(flyoutDef);
      return;
    }
    const categoryName = this.getSelectedCategoryName();
    const isOpening = !this.isVisible() || categoryName !== this.lastCategoryName;
    if (categoryName !== this.lastCategoryName) {
      this.lastCategoryName = categoryName;
      this.setQuery('');
    }
    this.lastFlyoutDef = flyoutDef;
    this.isShowing = true;
    try {
      // super.show calls normalizeSeparators, which removes the items that don't match the search.
      super.show(flyoutDef);
    } finally {
      this.isShowing = false;
    }
    this.updateSearchBarDisplay();
    if (!this.query) {
      this.unfilteredWidth = this.getWidth();
    }
    // When a category is opened with the mouse, put the focus in the search bar so the user can
    // start typing. Not with the keyboard, where the arrow keys should still move between
    // categories, or on a touch screen, where it would show the on-screen keyboard.
    if (isOpening && lastPointerType === 'mouse') {
      this.focusSearchBarSoon(categoryName);
    }
  }

  /**
   * Focuses the search bar after the toolbox has finished handling the click on the category,
   * which focuses the category.
   */
  private focusSearchBarSoon(categoryName: string | null): void {
    setTimeout(() => {
      if (this.isVisible() &&
          this.getSelectedCategoryName() === categoryName &&
          this.searchInput &&
          document.activeElement !== this.searchInput &&
          !Blockly.getFocusManager().ephemeralFocusTaken()) {
        this.focusInput();
      }
    });
  }

  override setVisible(visible: boolean): void {
    super.setVisible(visible);
    this.updateSearchBarDisplay();
  }

  override setContainerVisible(visible: boolean): void {
    super.setContainerVisible(visible);
    this.updateSearchBarDisplay();
  }

  /** Removes the items that don't match the search, then normalizes the separators. */
  protected override normalizeSeparators(contents: Blockly.FlyoutItem[]): Blockly.FlyoutItem[] {
    if (this.query && this.isSearchable()) {
      const kept: Blockly.FlyoutItem[] = [];
      for (const item of contents) {
        if (item.getType().toLowerCase() === SEPARATOR_TYPE) {
          // Don't start with a separator.
          if (kept.length) {
            kept.push(item);
          }
        } else if (this.itemMatchesQuery(item)) {
          kept.push(item);
        } else {
          this.getInflaterForType(item.getType())?.disposeItem(item);
        }
      }
      contents = kept;
    }
    return super.normalizeSeparators(contents);
  }

  /** Puts the search bar at the top of the flyout and the flyout's contents below it. */
  protected override positionAt_(width: number, height: number, x: number, y: number): void {
    if (!this.isSearchable()) {
      super.positionAt_(width, height, x, y);
      return;
    }
    const searchBar = this.getOrCreateSearchBar();
    searchBar.style.left = `${x}px`;
    searchBar.style.top = `${y}px`;
    searchBar.style.width = `${width}px`;
    searchBar.style.height = `${SEARCH_BAR_HEIGHT}px`;
    const contentsHeight = Math.max(0, height - SEARCH_BAR_HEIGHT);
    this.setBackgroundPathBelowSearchBar(width, contentsHeight);
    super.positionAt_(width, contentsHeight, x, y + SEARCH_BAR_HEIGHT);
    this.applySearchBarStyle();
  }

  /** Keeps the flyout from getting narrower while searching. */
  protected override reflowInternal_(): void {
    super.reflowInternal_();
    if (!this.query || !this.isSearchable()) {
      return;
    }
    const minWidth = Math.max(this.unfilteredWidth, MIN_WIDTH_WHILE_SEARCHING);
    const oldWidth = this.getWidth();
    if (oldWidth < minWidth) {
      if (this.RTL) {
        const dx = (minWidth - oldWidth) / this.getWorkspace().scale;
        for (const item of this.getContents()) {
          item.getElement().moveBy(dx, 0);
        }
      }
      this.width_ = minWidth;
      this.position();
      this.targetWorkspace.resizeContents();
      this.targetWorkspace.recordDragTargets();
    }
  }

  /**
   * Returns true if this flyout belongs to a toolbox with categories in the main workspace (not
   * a mutator's flyout).
   */
  private isSearchable(): boolean {
    const targetWorkspace = this.targetWorkspace as Blockly.WorkspaceSvg | undefined;
    return !!targetWorkspace && !targetWorkspace.isMutator && !!targetWorkspace.getToolbox();
  }

  private getSelectedCategoryName(): string | null {
    const selectedItem = this.targetWorkspace.getToolbox()?.getSelectedItem();
    if (selectedItem && 'getName' in selectedItem && typeof selectedItem.getName === 'function') {
      return (selectedItem as Blockly.ISelectableToolboxItem).getName();
    }
    return null;
  }

  private itemMatchesQuery(item: Blockly.FlyoutItem): boolean {
    const element = item.getElement();
    if (element instanceof Blockly.BlockSvg) {
      return textMatches(element.toString(), this.query) ||
          (searchTooltips && textMatches(getTooltip(element), this.query));
    }
    if (element instanceof Blockly.FlyoutButton) {
      // Labels are headings for the blocks after them, which may not match.
      return !element.isLabel() && textMatches(element.getButtonText(), this.query);
    }
    return false;
  }

  /** Sets the search text, updating the search bar. Returns true if the search changed. */
  private setQuery(text: string): boolean {
    if (this.searchInput && this.searchInput.value !== text) {
      this.searchInput.value = text;
    }
    const query = text.trim().toLowerCase();
    if (query === this.query) {
      return false;
    }
    this.query = query;
    return true;
  }

  /** Shows the flyout again for the current search. */
  private onSearchInput(): void {
    if (!this.searchInput || !this.setQuery(this.searchInput.value)) {
      return;
    }
    this.showAgain();
  }

  /** Updates the tooltips button, and the search results, for a change to searchTooltips. */
  onSearchTooltipsChanged(): void {
    this.updateTooltipsButton();
    if (this.query) {
      this.showAgain();
    }
  }

  private showAgain(): void {
    if (this.isVisible() && this.lastFlyoutDef !== null) {
      this.show(this.lastFlyoutDef);
      this.scrollToStart();
    }
  }

  /** Returns the toggle button for whether tooltips are searched, which shows an info icon. */
  private createTooltipsButton(): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'mrcFlyoutSearchTooltips';
    button.setAttribute('aria-label', Blockly.Msg['SEARCH_TOOLBOX_TOOLTIPS']);
    button.innerHTML = renderIconDefinitionToSVGElement(InfoCircleOutlinedSvg, {
      extraSVGAttrs: {
        width: '16',
        height: '16',
        fill: 'currentColor',
      },
    });
    // The button is styled in index.css, which can style hovering and focus.

    button.addEventListener('click', () => {
      setSearchTooltips(!searchTooltips);
      searchTooltipsListener?.(searchTooltips);
    });
    // Clicking the button shouldn't take the focus from where it is (usually the search input),
    // since Blockly closes the flyout when the focus goes somewhere it doesn't know about.
    button.addEventListener('mousedown', (e) => e.preventDefault());

    this.tooltipsButton = button;
    this.updateTooltipsButton();
    return button;
  }

  /** Makes the tooltips button show whether tooltips are searched. */
  private updateTooltipsButton(): void {
    const button = this.tooltipsButton;
    if (!button) {
      return;
    }
    button.setAttribute('aria-pressed', String(searchTooltips));
    button.title = Blockly.Msg[
        searchTooltips ? 'SEARCH_TOOLBOX_TOOLTIPS_ON' : 'SEARCH_TOOLBOX_TOOLTIPS_OFF'];
  }

  private getOrCreateSearchBar(): HTMLDivElement {
    if (this.searchBar) {
      return this.searchBar;
    }
    const searchBar = document.createElement('div');
    searchBar.className = 'mrcFlyoutSearchBar';
    searchBar.style.position = 'absolute';
    searchBar.style.zIndex = '21'; // Above the flyout, which is 20.
    searchBar.style.boxSizing = 'border-box';
    searchBar.style.padding = '4px 8px';
    searchBar.style.display = 'flex';
    searchBar.style.alignItems = 'center';

    const input = document.createElement('input');
    input.type = 'search';
    input.className = 'mrcFlyoutSearchInput';
    input.placeholder = Blockly.Msg['SEARCH_TOOLBOX'];
    input.setAttribute('aria-label', Blockly.Msg['SEARCH_TOOLBOX']);
    input.spellcheck = false;
    input.autocomplete = 'off';
    input.style.flex = '1';
    input.style.minWidth = '0';
    input.style.boxSizing = 'border-box';
    input.style.padding = '3px 6px';
    input.style.border = '1px solid #888';
    input.style.borderRadius = '4px';
    input.style.font = 'inherit';
    input.style.fontSize = '13px';

    // Blockly closes the flyout when the DOM focus leaves the toolbox and the flyout, so take
    // ephemeral focus before the input gets focus.
    input.addEventListener('mousedown', (e) => {
      if (document.activeElement !== input) {
        e.preventDefault();
        this.focusInput();
      }
    });
    input.addEventListener('focus', () => this.focusInput());
    // Keep the ephemeral focus while the focus moves within the search bar (for example, with
    // shift-tab to the Tooltips checkbox).
    searchBar.addEventListener('focusout', (e) => {
      if (!(e.relatedTarget instanceof Node && searchBar.contains(e.relatedTarget))) {
        this.releaseFocus();
      }
    });
    input.addEventListener('input', () => this.onSearchInput());
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && input.value) {
        e.preventDefault();
        e.stopPropagation();
        input.value = '';
        this.onSearchInput();
      }
    });

    searchBar.appendChild(this.createTooltipsButton());
    searchBar.appendChild(input);
    this.targetWorkspace.getInjectionDiv().appendChild(searchBar);
    this.searchBar = searchBar;
    this.searchInput = input;
    this.updateSearchBarDisplay();
    return searchBar;
  }

  private focusInput(): void {
    if (!this.searchInput) {
      return;
    }
    const focusManager = Blockly.getFocusManager();
    if (!this.returnEphemeralFocus && !focusManager.ephemeralFocusTaken()) {
      // Taking ephemeral focus blurs the tree that has focus. The toolbox closes the flyout when
      // it's blurred, but the flyout's workspace stays open while ephemeral focus is held, so
      // focus the flyout's workspace first. The toolbox has focus after a category is clicked.
      const flyoutWorkspace = this.getWorkspace();
      if (focusManager.getFocusedTree() !== flyoutWorkspace) {
        focusManager.focusNode(flyoutWorkspace);
      }
      // This focuses the input.
      this.returnEphemeralFocus = focusManager.takeEphemeralFocus(this.searchInput);
    } else if (document.activeElement !== this.searchInput) {
      this.searchInput.focus();
    }
  }

  private releaseFocus(): void {
    if (this.returnEphemeralFocus) {
      const returnEphemeralFocus = this.returnEphemeralFocus;
      this.returnEphemeralFocus = null;
      // Don't take the focus back from wherever it went.
      returnEphemeralFocus(false);
    }
  }

  private updateSearchBarDisplay(): void {
    if (!this.searchBar || this.isShowing) {
      return;
    }
    const shown = this.isSearchable() && !!this.svgGroup_ &&
        this.svgGroup_.style.display !== 'none';
    const focused = document.activeElement;
    if (!shown && focused instanceof HTMLElement && this.searchBar.contains(focused)) {
      // Release the ephemeral focus before the search bar loses the DOM focus, so Blockly sees it.
      this.releaseFocus();
      focused.blur();
    }
    this.searchBar.style.display = shown ? 'flex' : 'none';
  }

  /** Makes the search bar look like part of the flyout, in the current theme. */
  private applySearchBarStyle(): void {
    if (!this.searchBar || !this.searchInput || !this.svgBackground_) {
      return;
    }
    const style = getComputedStyle(this.svgBackground_);
    this.searchBar.style.backgroundColor = withOpacity(style.fill, style.fillOpacity);
    const theme = this.targetWorkspace.getTheme();
    const inputBackground = theme.getComponentStyle('workspaceBackgroundColour');
    const inputForeground = theme.getComponentStyle('flyoutForegroundColour');
    this.searchInput.style.backgroundColor = inputBackground ?? '#fff';
    this.searchInput.style.color = inputForeground ?? '#000';
    // Used by the styles of the tooltips button in index.css.
    this.searchBar.style.setProperty('--mrc-flyout-search-foreground', inputForeground ?? '#000');
  }

  /**
   * Draws the flyout's background like VerticalFlyout does, but with a square corner at the top,
   * where it meets the search bar.
   */
  private setBackgroundPathBelowSearchBar(width: number, height: number): void {
    if (!this.svgBackground_) {
      return;
    }
    const r = this.CORNER_RADIUS;
    const atRight = this.toolboxPosition_ === Blockly.utils.toolbox.Position.RIGHT;
    const edgeWidth = width - r;
    const path = [
      'M', atRight ? width : 0, 0,
      'h', atRight ? -width : width,
      'v', Math.max(0, height - r),
      'a', r, r, 0, 0, atRight ? 0 : 1, atRight ? r : -r, r,
      'h', atRight ? edgeWidth : -edgeWidth,
      'z',
    ];
    this.svgBackground_.setAttribute('d', path.join(' '));
  }
}

function textMatches(text: string, query: string): boolean {
  return text.toLowerCase().includes(query);
}

function getTooltip(block: Blockly.BlockSvg): string {
  try {
    return block.getTooltip();
  } catch (e) {
    return '';
  }
}

/** Returns a CSS colour for an rgb() colour with the given opacity. */
function withOpacity(colour: string, opacity: string): string {
  const match = colour.match(/^rgb\(([^)]*)\)$/);
  if (match && opacity && opacity !== '1') {
    return `rgba(${match[1]}, ${opacity})`;
  }
  return colour;
}

Blockly.registry.register(
    Blockly.registry.Type.FLYOUTS_VERTICAL_TOOLBOX, REGISTRATION_NAME, SearchableFlyout);

export const pluginInfo = {
  [Blockly.registry.Type.FLYOUTS_VERTICAL_TOOLBOX as any]: REGISTRATION_NAME,
};
