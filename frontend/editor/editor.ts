// Copyright (c) FIRST and other WPILib contributors.

/**
 * @author lizlooney@google.com (Liz Looney)
 */

import * as Blockly from 'blockly/core';

import { extendedPythonGenerator, OpModeDetails } from './extended_python_generator';
import * as commonStorage from '../storage/common_storage';
import * as storageModule from '../storage/module';
import * as storageModuleContent from '../storage/module_content';
import * as storageNames from '../storage/names';
import * as storageProject from '../storage/project';
import * as classMethodDef from '../blocks/mrc_class_method_def';
import * as opmodeDetails from '../blocks/mrc_opmode_details';
import * as blockSteps from '../blocks/mrc_steps';
import * as mechanismComponentHolder from '../blocks/mrc_mechanism_component_holder';
import * as portConflicts from '../blocks/utils/port_conflicts';
import { canChangeVariableTypes, updateVariableTypes } from '../blocks/utils/variable_types';
import { updateReturnWarnings } from '../blocks/mrc_return';
import * as workspaces from '../blocks/utils/workspaces';
//import { testAllBlocksInToolbox } from '../toolbox/toolbox_tests';
import { applyExpandedCategories, getToolboxJSON } from '../toolbox/toolbox';
import * as toolboxItems from '../toolbox/items';
import { EMPTY_LIBRARY_TOOLBOX, LibraryComponents, LibraryToolbox } from '../toolbox/library_toolbox';
import { mrcAddMechanismBlockToRobotBlocks } from '../blocks/mrc_mechanism_component_holder';
import { LibraryInfo, libraryInfoToString } from '../blocks/utils/python_json_types';

const EMPTY_TOOLBOX: Blockly.utils.toolbox.ToolboxInfo = {
  kind: 'categoryToolbox',
  contents: [],
};

const MRC_ON_LOAD = 'mrcOnLoad';
const MRC_ON_CREATE = 'mrcOnCreate';
const MRC_ON_CHANGE = 'mrcOnChange';
const MRC_ON_MOVE = 'mrcOnMove';
const MRC_ON_DESCENDANT_DISCONNECT = 'mrcOnDescendantDisconnect';
const MRC_ON_ANCESTOR_MOVE = 'mrcOnAncestorMove';
const MRC_ON_MODULE_CURRENT = 'mrcOnModuleCurrent';
const MRC_ON_MUTATOR_OPEN = 'mrcOnMutatorOpen';
const MRC_ON_VARIABLE_TYPE_CHANGE = 'mrcOnVariableTypeChange';
const MRC_ON_MECHANISM_COMPONENTS_CHANGED = 'mrcOnMechanismComponentsChanged';
const MRC_SHOW_SIMPLE_CLASS_NAMES = 'mrcShowSimpleClassNames';
const MRC_GET_MISSING_LIBRARY = 'mrcGetMissingLibrary';

export class Editor {
  private static workspaceIdToEditor: { [workspaceId: string]: Editor } = {};
  private static modulePathToEditor: { [modulePath: string]: Editor } = {};

  private readonly blocklyWorkspace: Blockly.WorkspaceSvg;
  private readonly module: storageModule.Module;
  private readonly projectName: string;
  private readonly storage: commonStorage.Storage;
  private readonly modulePath: string;
  private readonly robotPath: string;
  private moduleContentText: string;
  private projectInfo: storageProject.ProjectInfo;
  private modulePathToModuleContent: {[modulePath: string]: storageModuleContent.ModuleContent} = {};
  private robotContent: storageModuleContent.ModuleContent | null = null;
  private mechanisms: storageModule.Mechanism[] = [];
  private mechanismClassNameToModuleContent: {[mechanismClassName: string]: storageModuleContent.ModuleContent} = {};
  private opModes: storageModule.OpMode[] = [];
  private bindedOnChange: any = null;
  private shownPythonToolboxCategories: Set<string> | null = null;
  private libraryToolbox: LibraryToolbox = EMPTY_LIBRARY_TOOLBOX;
  private showSimpleClassNames: boolean = false;
  private showLoopBlocks: boolean = false;
  private toolbox: Blockly.utils.toolbox.ToolboxInfo = EMPTY_TOOLBOX;
  private toolboxUpdateTimeout: NodeJS.Timeout | null = null;
  private portConflictTimeout: NodeJS.Timeout | null = null;
  private createdBlockIds: Set<String> = new Set();

  constructor(
      blocklyWorkspace: Blockly.WorkspaceSvg,
      module: storageModule.Module,
      project: storageProject.Project,
      storage: commonStorage.Storage,
      moduleContentText: string) {
    workspaces.addWorkspace(blocklyWorkspace, module.moduleType);
    this.blocklyWorkspace = blocklyWorkspace;
    this.module = module;
    this.projectName = project.projectName;
    this.storage = storage;
    this.modulePath = module.modulePath;
    this.robotPath = project.robot.modulePath;
    this.moduleContentText = moduleContentText;
    this.projectInfo = project.projectInfo;
    // parseModules will be called async after construction
    Editor.workspaceIdToEditor[blocklyWorkspace.id] = this;
    Editor.modulePathToEditor[this.modulePath] = this;
  }

  private onChangeWhileLoading(event: Blockly.Events.Abstract) {
    if (!this.blocklyWorkspace.rendered) {
      // This editor has been abandoned.
      return;
    }
    if (event.type === Blockly.Events.FINISHED_LOADING) {
      this.onFinishedLoading();
      return;
    }

    // Look at mrc_call_python_function blocks that might need updating if the
    // function definition has changed.
    if (event.type === Blockly.Events.BLOCK_CREATE) {
      const blockCreateEvent = event as Blockly.Events.BlockCreate;
      if (blockCreateEvent.ids) {
        blockCreateEvent.ids.forEach(id => {
          const block = this.blocklyWorkspace.getBlockById(id);
          if (block) {
            this.createdBlockIds.add(block.id);
            if (MRC_ON_LOAD in block && typeof block[MRC_ON_LOAD] === 'function') {
              block[MRC_ON_LOAD](this);
            }
            if (MRC_SHOW_SIMPLE_CLASS_NAMES in block && typeof block[MRC_SHOW_SIMPLE_CLASS_NAMES] === 'function') {
              block[MRC_SHOW_SIMPLE_CLASS_NAMES](this, this.showSimpleClassNames);
            }
          }
        });
      }
    }
  }

  private onFinishedLoading(): void {
    // Remove the while-loading listener.
    this.blocklyWorkspace.removeChangeListener(this.bindedOnChange);

    // Add the after-loading listener.
    this.bindedOnChange = this.onChangeAfterLoading.bind(this);
    this.blocklyWorkspace.addChangeListener(this.bindedOnChange);

    if (this.module.moduleType === storageModule.ModuleType.OPMODE) {
      opmodeDetails.checkOpMode(this.blocklyWorkspace, this);
    }
    this.checkPortConflictsAfterDelay();

    // Variables in projects saved before variables had types get their types now.
    updateVariableTypes(this.blocklyWorkspace);
    updateReturnWarnings(this.blocklyWorkspace);
  }

  private onChangeAfterLoading(event: Blockly.Events.Abstract) {
    if (!this.blocklyWorkspace.rendered) {
      // This editor has been abandoned.
      return;
    }
    if (this.blocklyWorkspace.isDragging()) {
      return;
    }

    // Check for duplicate ports here, before the code below that can return early, so that
    // we don't miss any changes. The check itself is delayed, which means it happens after
    // the blocks below have handled the event.
    if (!event.isUiEvent) {
      this.checkPortConflictsAfterDelay();
    }

    if (event.type === Blockly.Events.VIEWPORT_CHANGE) {
      this.setPasteLocation();
    }

    // Variables get their types from the values assigned to them.
    if (canChangeVariableTypes(event)) {
      updateVariableTypes(this.blocklyWorkspace);
      // Return values can have different types after blocks move or variable types change.
      updateReturnWarnings(this.blocklyWorkspace);
    }

    if (event instanceof Blockly.Events.VarTypeChange) {
      if (event.varId) {
        // Call MRC_ON_VARIABLE_TYPE_CHANGE on the blocks that use the variable.
        Blockly.Variables.getVariableUsesById(this.blocklyWorkspace, event.varId)
            .forEach(block => {
              if (MRC_ON_VARIABLE_TYPE_CHANGE in block && typeof block[MRC_ON_VARIABLE_TYPE_CHANGE] === 'function') {
                block[MRC_ON_VARIABLE_TYPE_CHANGE](this);
              }
            });
      }
    }

    if (event.type === Blockly.Events.BLOCK_CREATE) {
      const blockCreateEvent = event as Blockly.Events.BlockCreate;
      if (blockCreateEvent.ids) {
        blockCreateEvent.ids.forEach(id => {
          const block = this.blocklyWorkspace.getBlockById(id);
          if (block) {
            this.createdBlockIds.add(block.id);
            if (MRC_ON_CREATE in block && typeof block[MRC_ON_CREATE] === 'function') {
              block[MRC_ON_CREATE](this);
            }
            if (MRC_SHOW_SIMPLE_CLASS_NAMES in block && typeof block[MRC_SHOW_SIMPLE_CLASS_NAMES] === 'function') {
              block[MRC_SHOW_SIMPLE_CLASS_NAMES](this, this.showSimpleClassNames);
            }
          }
        });
      }
    }

    if (event.type === Blockly.Events.BLOCK_CHANGE) {
      const blockChangeEvent = event as Blockly.Events.BlockChange;
      if (blockChangeEvent.blockId) {
        const block = this.blocklyWorkspace.getBlockById(blockChangeEvent.blockId);
        if (block) {
          if (MRC_ON_CHANGE in block && typeof block[MRC_ON_CHANGE] === 'function') {
            block[MRC_ON_CHANGE](this, blockChangeEvent);
          }
        }
      }
    }

    if (event.type === Blockly.Events.BLOCK_MOVE) {
      const blockMoveEvent = event as Blockly.Events.BlockMove;

      // When the user drags a block (or a group of blocks) from the toolbox onto the workspace, we
      // don't get a BLOCK_CREATE event for it, but we do get a BLOCK_MOVE event. If we get a
      // BLOCK_MOVE event for a block that we never got a BLOCK_CREATED event for it, simulated it
      // now.
      if (blockMoveEvent.blockId && !this.createdBlockIds.has(blockMoveEvent.blockId)) {
        const block = this.blocklyWorkspace.getBlockById(blockMoveEvent.blockId);
        if (block) {
          block.getDescendants(false)
              .filter(b => !this.createdBlockIds.has(b.id))
              .forEach(newBlock => {
                this.createdBlockIds.add(newBlock.id);
                if (MRC_ON_CREATE in newBlock && typeof newBlock[MRC_ON_CREATE] === 'function') {
                  newBlock[MRC_ON_CREATE](this);
                }
              });
        }
      }

      const reason: string[] = blockMoveEvent.reason ?? [];
      if (reason.includes('disconnect') && blockMoveEvent.oldParentId) {
        const oldParent = this.blocklyWorkspace.getBlockById(blockMoveEvent.oldParentId!);
        if (oldParent) {
          const rootBlock = oldParent.getRootBlock();
          if (rootBlock) {
            // Call MRC_ON_DESCENDANT_DISCONNECT on the root block of the block that was disconnected.
            if (MRC_ON_DESCENDANT_DISCONNECT in rootBlock && typeof rootBlock[MRC_ON_DESCENDANT_DISCONNECT] === 'function') {
              rootBlock[MRC_ON_DESCENDANT_DISCONNECT](this);
            }
          }
        }
      }

      const block = this.blocklyWorkspace.getBlockById(blockMoveEvent.blockId!);
      if (!block) {
        return;
      }
      // Call MRC_ON_MOVE on the block that was moved.
      if (MRC_ON_MOVE in block && typeof block[MRC_ON_MOVE] === 'function') {
        block[MRC_ON_MOVE](this, reason);
      }
      // Call MRC_ON_ANCESTOR_MOVE on all descendents of the block that was moved.
      block.getDescendants(false).forEach(descendant => {
        if (MRC_ON_ANCESTOR_MOVE in descendant && typeof descendant[MRC_ON_ANCESTOR_MOVE] === 'function') {
          descendant[MRC_ON_ANCESTOR_MOVE]();
        }
      });
    }

    if (event.type === Blockly.Events.BLOCK_DELETE) {
      const blockDeleteEvent = event as Blockly.Events.BlockDelete;
      if (blockDeleteEvent.ids) {
         blockDeleteEvent.ids.forEach(id => this.createdBlockIds.delete(id));
      }
    }

    if (event.type === Blockly.Events.BUBBLE_OPEN) {
      const bubbleOpenEvent = event as Blockly.Events.BubbleOpen;
      if (bubbleOpenEvent.bubbleType === 'mutator' && bubbleOpenEvent.isOpen) {
        const block = this.blocklyWorkspace.getBlockById(bubbleOpenEvent.blockId!);
        if (!block) {
          return;
        }
        // Call MRC_ON_MUTATOR_OPEN on the block.
        if (MRC_ON_MUTATOR_OPEN in block && typeof block[MRC_ON_MUTATOR_OPEN] === 'function') {
          block[MRC_ON_MUTATOR_OPEN]();
        }
      }
    }

    if (this.module.moduleType === storageModule.ModuleType.OPMODE) {
      opmodeDetails.checkOpMode(this.blocklyWorkspace, this);
    }
  }

  public async makeCurrent(project: storageProject.Project): Promise<void> {
    // Update project info to keep it synchronized
    this.projectInfo = project.projectInfo;
    // Parse modules since they might have changed.
    await this.parseModules(project);
    this.updateToolboxImpl();

    // Go through all the blocks in the workspace and call their mrcOnModuleCurrent method.
    this.blocklyWorkspace.getAllBlocks().forEach(block => {
      if (MRC_ON_MODULE_CURRENT in block && typeof block[MRC_ON_MODULE_CURRENT] === 'function') {
        block[MRC_ON_MODULE_CURRENT](this);
      }
    });

    if (Blockly.clipboard.getLastCopiedWorkspace()) {
      Blockly.clipboard.setLastCopiedWorkspace(this.blocklyWorkspace);

      setTimeout(() => {
        this.blocklyWorkspace.markFocused();
        Blockly.getFocusManager().focusNode(this.blocklyWorkspace);
        this.setPasteLocation();
      });
    }
  }

  /**
   * Returns the libraries that blocks in this workspace need but that aren't available, because
   * the classes the blocks use from them don't exist, sorted by name.
   */
  public getMissingLibraries(): LibraryInfo[] {
    const missing = new Map<string, LibraryInfo>();
    this.blocklyWorkspace.getAllBlocks().forEach(block => {
      if (MRC_GET_MISSING_LIBRARY in block && typeof block[MRC_GET_MISSING_LIBRARY] === 'function') {
        const library = block[MRC_GET_MISSING_LIBRARY]() as LibraryInfo | null;
        if (library) {
          missing.set(libraryInfoToString(library), library);
        }
      }
    });
    return [...missing.values()].sort((a, b) =>
        a.name.localeCompare(b.name) || a.version.localeCompare(b.version));
  }

  public abandon(): void {
    workspaces.removeWorkspace(this.blocklyWorkspace);
    if (this.blocklyWorkspace.id in Editor.workspaceIdToEditor) {
      delete Editor.workspaceIdToEditor[this.blocklyWorkspace.id];
    }
    if (this.modulePath in Editor.modulePathToEditor) {
      delete Editor.modulePathToEditor[this.modulePath];
    }
  }

  private async parseModules(project: storageProject.Project): Promise<void> {
    // Fetch all module content from storage
    const modulePaths: string[] = [
      project.robot.modulePath,
      ...project.mechanisms.map(m => m.modulePath),
      ...project.opModes.map(o => o.modulePath),
    ];

    const modulePathToContentText: {[modulePath: string]: string} = {};
    await Promise.all(
      modulePaths.map(async (modulePath) => {
        modulePathToContentText[modulePath] = await this.storage.fetchFileContentText(modulePath);
      })
    );

    // Parse the modules.
    this.modulePathToModuleContent = {}
    for (const modulePath in modulePathToContentText) {
      const moduleContentText = modulePathToContentText[modulePath];
      this.modulePathToModuleContent[modulePath] = storageModuleContent.parseModuleContentText(
          moduleContentText);
    }

    this.robotContent = this.modulePathToModuleContent[this.robotPath];

    this.mechanisms = project.mechanisms;
    this.mechanismClassNameToModuleContent = {};
    for (const mechanism of this.mechanisms) {
      const moduleContent = this.modulePathToModuleContent[mechanism.modulePath];
      if (!moduleContent) {
        console.error(this.modulePath + ' editor.parseModules - modulePathToModuleContent["' +
            mechanism.modulePath + '"] is undefined');
        continue;
      }
      this.mechanismClassNameToModuleContent[mechanism.className] = moduleContent;
    }

    this.opModes = project.opModes;
  }

  public loadModuleBlocks() {
    if (!this.blocklyWorkspace.rendered) {
      // This editor has been abandoned.
      return;
    }
    // Add the while-loading listener.
    this.bindedOnChange = this.onChangeWhileLoading.bind(this);
    this.blocklyWorkspace.addChangeListener(this.bindedOnChange);
    const moduleContent = this.modulePathToModuleContent[this.modulePath];
    Blockly.serialization.workspaces.load(moduleContent.getBlocks(), this.blocklyWorkspace);
  }

  public updateToolboxAfterDelay(): void {
    if (this.toolboxUpdateTimeout) {
      clearTimeout(this.toolboxUpdateTimeout);
    }
    this.toolboxUpdateTimeout = setTimeout(() => {
      this.updateToolboxImpl();
      this.toolboxUpdateTimeout = null;
    }, 100);
  }

  /**
   * Checks, after a short delay, whether any components or mechanisms in this module are
   * using the same hardware port. Only the robot module specifies ports, so this does
   * nothing for the other module types.
   */
  public checkPortConflictsAfterDelay(): void {
    if (this.module.moduleType !== storageModule.ModuleType.ROBOT) {
      return;
    }
    if (this.portConflictTimeout) {
      clearTimeout(this.portConflictTimeout);
    }
    this.portConflictTimeout = setTimeout(() => {
      this.portConflictTimeout = null;
      if (!this.blocklyWorkspace.rendered) {
        // This editor has been abandoned.
        return;
      }
      portConflicts.checkPortConflicts(this.blocklyWorkspace);
    }, 100);
  }

  public updateShowSimpleClassNames(showSimpleClassNames: boolean): void {
    this.showSimpleClassNames = showSimpleClassNames;
    this.updateToolboxImpl();

    // Go through all the blocks in the workspace and call their mrcOnShowSimpleClassNamesChanged method.
    this.blocklyWorkspace.getAllBlocks().forEach(block => {
      if (MRC_SHOW_SIMPLE_CLASS_NAMES in block && typeof block[MRC_SHOW_SIMPLE_CLASS_NAMES] === 'function') {
        block[MRC_SHOW_SIMPLE_CLASS_NAMES](this, this.showSimpleClassNames);
      }
    });
  }

  public getShowSimpleClassNames(): boolean {
    return this.showSimpleClassNames;
  }

  /** Shows or hides the advanced Loops category in the toolbox. */
  public updateShowLoopBlocks(showLoopBlocks: boolean): void {
    if (showLoopBlocks === this.showLoopBlocks) {
      return;
    }
    this.showLoopBlocks = showLoopBlocks;
    this.updateToolboxImpl();
  }

  public getShowLoopBlocks(): boolean {
    return this.showLoopBlocks;
  }

  public getShownPythonToolboxCategories(): Set<string> | null {
    return this.shownPythonToolboxCategories;
  }

  public getLibraryToolboxCategories(): toolboxItems.Category[] {
    return this.libraryToolbox.categories;
  }

  public getLibraryComponents(): LibraryComponents[] {
    return this.libraryToolbox.components;
  }

  public updateToolbox(
      shownPythonToolboxCategories: Set<string>,
      libraryToolbox: LibraryToolbox): void {
    this.shownPythonToolboxCategories = shownPythonToolboxCategories;
    this.libraryToolbox = libraryToolbox;
    this.updateToolboxImpl();
  }

  private updateToolboxImpl(): void {
    if (!this.blocklyWorkspace.rendered) {
      // This editor has been abandoned.
      return;
    }
    const toolbox = getToolboxJSON(this);
    const previousToolbox = this.blocklyWorkspace.getToolbox();
    if (previousToolbox) {
      applyExpandedCategories(previousToolbox, toolbox);
    }
    if (toolbox != this.toolbox) {
      this.toolbox = toolbox;
      this.blocklyWorkspace.updateToolbox(toolbox);
      // testAllBlocksInToolbox(toolbox, this.module.moduleType);
    }
  }

  public getBlocklyWorkspace(): Blockly.WorkspaceSvg {
    return this.blocklyWorkspace;
  }

  public getModuleType(): storageModule.ModuleType {
    return this.module.moduleType;
  }

  public getAllOpModeDetails(): OpModeDetails[] {
    const result: OpModeDetails[] = [];
    for (const opMode of this.opModes) {
      // If there's a live editor for this opmode, read directly from its workspace
      // so we pick up changes that haven't been saved to storage yet —
      // the same way getAllComponentsFromMechanism reads from the live workspace.
      const liveEditor = Editor.modulePathToEditor[opMode.modulePath];
      if (liveEditor) {
        const blocks = Blockly.serialization.workspaces.save(liveEditor.getBlocklyWorkspace());
        const details = opmodeDetails.getOpModeDetailsFromBlocksJson(blocks, opMode.className);
        if (details) {
          result.push(details);
          continue;
        }
      }
      // Fall back to the cached content fetched from storage during parseModules.
      const moduleContent = this.modulePathToModuleContent[opMode.modulePath];
      if (!moduleContent) continue;
      const details = opmodeDetails.getOpModeDetailsFromBlocksJson(moduleContent.getBlocks(), opMode.className);
      if (details) result.push(details);
    }
    return result;
  }

  private getModuleContentText(): string {
    if (!this.blocklyWorkspace.rendered) {
      // This editor has been abandoned.
      throw new Error('getModuleContentText: this.blocklyWorkspace has been disposed.');
    }

    // Generate python because some parts of components and methods are affected.
    if (this.module.moduleType === storageModule.ModuleType.ROBOT) {
      extendedPythonGenerator.setAllOpModeDetails(this.getAllOpModeDetails());
    }
    // The gamepad blocks in every module need the config (see TabContent).
    extendedPythonGenerator.setGamepadConfig(this.projectInfo.gamepadConfig);
    extendedPythonGenerator.mrcWorkspaceToCode(this.blocklyWorkspace, this.module);

    const blocks = Blockly.serialization.workspaces.save(this.blocklyWorkspace);
    const mechanisms: storageModuleContent.MechanismInRobot[] = this.getMechanismsFromWorkspace();
    const components: storageModuleContent.Component[] = this.getComponentsFromWorkspace();
    const privateComponents: storageModuleContent.Component[] = this.getPrivateComponentsFromWorkspace();
    const methods: storageModuleContent.Method[] = (
        this.module.moduleType === storageModule.ModuleType.ROBOT ||
        this.module.moduleType === storageModule.ModuleType.MECHANISM)
        ? this.getMethodsForOutsideFromWorkspace()
        : [];
    return storageModuleContent.makeModuleContentText(
      this.module, blocks, mechanisms, components, privateComponents, methods);
  }

  private getMechanismsFromWorkspace(): storageModuleContent.MechanismInRobot[] {
    if (!this.blocklyWorkspace.rendered) {
      // This editor has been abandoned.
      throw new Error('this.blocklyWorkspace has been disposed.');
    }
    const mechanisms: storageModuleContent.MechanismInRobot[] = [];
    if (this.module.moduleType === storageModule.ModuleType.ROBOT) {
      mechanismComponentHolder.getMechanisms(this.blocklyWorkspace, mechanisms);
    }
    return mechanisms;
  }

  private getComponentsFromWorkspace(): storageModuleContent.Component[] {
    if (!this.blocklyWorkspace.rendered) {
      // This editor has been abandoned.
      throw new Error('this.blocklyWorkspace has been disposed.');
    }
    const components: storageModuleContent.Component[] = [];
    if (this.module.moduleType === storageModule.ModuleType.ROBOT ||
        this.module.moduleType === storageModule.ModuleType.MECHANISM) {
      mechanismComponentHolder.getComponents(this.blocklyWorkspace, components);
    }
    return components;
  }

  private getPrivateComponentsFromWorkspace(): storageModuleContent.Component[] {
    if (!this.blocklyWorkspace.rendered) {
      // This editor has been abandoned.
      throw new Error('this.blocklyWorkspace has been disposed.');
    }
    const components: storageModuleContent.Component[] = [];
    if (this.module.moduleType === storageModule.ModuleType.MECHANISM) {
      mechanismComponentHolder.getPrivateComponents(this.blocklyWorkspace, components);
    }
    return components;
  }

  public getAllComponentsFromWorkspace(): storageModuleContent.Component[] {
    if (!this.blocklyWorkspace.rendered) {
      // This editor has been abandoned.
      throw new Error('this.blocklyWorkspace has been disposed.');
    }
    const components: storageModuleContent.Component[] = [];
    if (this.module.moduleType === storageModule.ModuleType.ROBOT ||
        this.module.moduleType === storageModule.ModuleType.MECHANISM) {
      mechanismComponentHolder.getAllComponents(this.blocklyWorkspace, components);
    }
    return components;
  }

  public getMethodsForWithinFromWorkspace(): storageModuleContent.Method[] {
    if (!this.blocklyWorkspace.rendered) {
      // This editor has been abandoned.
      throw new Error('this.blocklyWorkspace has been disposed.');
    }
    const methods: storageModuleContent.Method[] = [];
    classMethodDef.getMethodsForWithin(this.blocklyWorkspace, methods);
    return methods;
  }

  private getMethodsForOutsideFromWorkspace(): storageModuleContent.Method[] {
    if (!this.blocklyWorkspace.rendered) {
      // This editor has been abandoned.
      throw new Error('this.blocklyWorkspace has been disposed.');
    }
    const methods: storageModuleContent.Method[] = [];
    classMethodDef.getMethodsForOutside(this.blocklyWorkspace, methods);
    return methods;
  }

  public getMethodNamesAlreadyOverriddenInWorkspace(): string[] {
    if (!this.blocklyWorkspace.rendered) {
      // This editor has been abandoned.
      throw new Error('this.blocklyWorkspace has been disposed.');
    }
    const methodNamesAlreadyOverridden: string[] = [];
    classMethodDef.getMethodNamesAlreadyOverriddenInWorkspace(
        this.blocklyWorkspace, methodNamesAlreadyOverridden);
    return methodNamesAlreadyOverridden;
  }
  public isStepsInWorkspace(): boolean {
    if (!this.blocklyWorkspace.rendered) {
      // This editor has been abandoned.
      throw new Error('this.blocklyWorkspace has been disposed.');
    }
    return blockSteps.isStepsInWorkspace(this.blocklyWorkspace);
  }

  public async saveModule(): Promise<string> {
    const moduleContentText = this.getModuleContentText();
    if (moduleContentText !== this.moduleContentText) {
      const mechanismComponentsChanged =
          this.module.moduleType === storageModule.ModuleType.MECHANISM &&
          getAllComponentsText(moduleContentText) !== getAllComponentsText(this.moduleContentText);
      await this.storage.saveFile(this.modulePath, moduleContentText);
      if (mechanismComponentsChanged) {
        // This is done before this.moduleContentText is set, so that if it fails, it is tried again
        // the next time the module is saved.
        await this.updateRobotForMechanism(moduleContentText);
      }
      this.moduleContentText = moduleContentText;
      await storageProject.saveProjectInfo(this.storage, this.projectName, this.projectInfo);
    }
    return moduleContentText;
  }

  /**
   * Updates the robot's blocks for this mechanism, so they have the arguments for this mechanism's
   * components, and saves the robot. It is called with this mechanism's content when its components
   * have changed. Otherwise the saved robot (and the code that is generated from it when deploying)
   * would only have the components that the mechanism had when the robot was last saved.
   */
  private async updateRobotForMechanism(mechanismContentText: string): Promise<void> {
    const robotEditor = Editor.getEditorForModulePath(this.robotPath);
    if (robotEditor && robotEditor.blocklyWorkspace.rendered) {
      // The robot is open, so its editor is updated and saved. Otherwise its editor could save its
      // blocks over the ones saved here.
      robotEditor.setMechanismModuleContent(
          this.module.className, storageModuleContent.parseModuleContentText(mechanismContentText));
      for (const block of robotEditor.blocklyWorkspace.getAllBlocks()) {
        if (MRC_ON_MECHANISM_COMPONENTS_CHANGED in block && typeof block[MRC_ON_MECHANISM_COMPONENTS_CHANGED] === 'function') {
          block[MRC_ON_MECHANISM_COMPONENTS_CHANGED](robotEditor, this.module.moduleId, this.module.className);
        }
      }
      await robotEditor.saveModule();
      return;
    }

    // The robot isn't open, so its blocks are updated in a headless workspace.
    const robotContentText = await this.storage.fetchFileContentText(this.robotPath);
    const robotContent = storageModuleContent.parseModuleContentText(robotContentText);
    const headlessWorkspace = workspaces.createHeadlessWorkspace(storageModule.ModuleType.ROBOT);
    try {
      Blockly.serialization.workspaces.load(robotContent.getBlocks(), headlessWorkspace);
      for (const block of headlessWorkspace.getAllBlocks()) {
        if (MRC_ON_MECHANISM_COMPONENTS_CHANGED in block && typeof block[MRC_ON_MECHANISM_COMPONENTS_CHANGED] === 'function') {
          block[MRC_ON_MECHANISM_COMPONENTS_CHANGED](this, this.module.moduleId, this.module.className);
        }
      }
      robotContent.setBlocks(Blockly.serialization.workspaces.save(headlessWorkspace));
    } finally {
      workspaces.destroyHeadlessWorkspace(headlessWorkspace);
    }
    const updatedRobotContentText = robotContent.getModuleContentText();
    if (updatedRobotContentText !== robotContentText) {
      await this.storage.saveFile(this.robotPath, updatedRobotContentText);
    }
  }

  /**
   * Returns the mechanisms defined in the robot.
   */
  public getMechanismsFromRobot(): storageModuleContent.MechanismInRobot[] {
    if (this.module.moduleType === storageModule.ModuleType.ROBOT) {
      return this.getMechanismsFromWorkspace();
    }
    if (this.robotContent) {
      return this.robotContent.getMechanisms();
    }
    throw new Error('getMechanismsFromRobot: this.robotContent is null.');
  }

  /**
   * Returns the components defined in the robot.
   */
  public getComponentsFromRobot(): storageModuleContent.Component[] {
    if (this.module.moduleType === storageModule.ModuleType.ROBOT) {
      return this.getComponentsFromWorkspace();
    }
    if (this.robotContent) {
      return this.robotContent.getComponents();
    }
    throw new Error('getComponentsFromRobot: this.robotContent is null.');
  }

  /**
   * Returns the methods defined in the robot.
   */
  public getMethodsFromRobot(): storageModuleContent.Method[] {
    if (this.module.moduleType === storageModule.ModuleType.ROBOT) {
      return this.getMethodsForWithinFromWorkspace();
    }
    if (this.robotContent) {
      return this.robotContent.getMethods();
    }
    throw new Error('getMethodsFromRobot: this.robotContent is null.');
  }

  /**
   * Returns the mechanisms in this project.
   */
  public getMechanisms(): storageModule.Mechanism[] {
    return this.mechanisms;
  }

  /**
   * Returns the Mechanism matching the given MechanismInRobot.
   */
  public getMechanism(mechanismInRobot: storageModuleContent.MechanismInRobot): storageModule.Mechanism | null {
    for (const mechanism of this.mechanisms) {
      const fullClassName = storageNames.pascalCaseToSnakeCase(mechanism.className) + '.' + mechanism.className;
      if (fullClassName === mechanismInRobot.className) {
        return mechanism;
      }
    }
    return null;
  }

  /**
   * Returns the regular components defined in the given mechanism.
   */
  public getComponentsFromMechanism(mechanism: storageModule.Mechanism): storageModuleContent.Component[] {
    if (this.module.modulePath === mechanism.modulePath) {
      return this.getComponentsFromWorkspace();
    }
    if (mechanism.className in this.mechanismClassNameToModuleContent) {
      return this.mechanismClassNameToModuleContent[mechanism.className].getComponents();
    }
    throw new Error('getComponentsFromMechanism: mechanism not found: ' + mechanism.className);
  }

  /**
   * Returns the private components defined in the given mechanism.
   */
  public getPrivateComponentsFromMechanism(mechanism: storageModule.Mechanism): storageModuleContent.Component[] {
    if (this.module.modulePath === mechanism.modulePath) {
      return this.getPrivateComponentsFromWorkspace();
    }
    if (mechanism.className in this.mechanismClassNameToModuleContent) {
      return this.mechanismClassNameToModuleContent[mechanism.className].getPrivateComponents();
    }
    throw new Error('getPrivateComponentsFromMechanism: mechanism not found: ' + mechanism.className);
  }

  /**
   * Returns ALL components (including private components) defined in the given mechanism.
   * This is used when creating mechanism blocks that need all components for port parameters.
   */
  public getAllComponentsFromMechanism(mechanism: storageModule.Mechanism): storageModuleContent.Component[] {
    if (this.module.modulePath === mechanism.modulePath) {
      return this.getAllComponentsFromWorkspace();
    }
    if (mechanism.className in this.mechanismClassNameToModuleContent) {
      const moduleContent = this.mechanismClassNameToModuleContent[mechanism.className];
      const allComponents: storageModuleContent.Component[] = [
        ...moduleContent.getComponents(),
        ...moduleContent.getPrivateComponents(),
      ]
      return allComponents;
    }
    throw new Error('getAllComponentsFromMechanism: mechanism not found: ' + mechanism.className);
  }

  /**
   * Returns the methods defined in the given mechanism.
   */
  public getMethodsFromMechanism(mechanism: storageModule.Mechanism): storageModuleContent.Method[] {
    if (this.module.modulePath === mechanism.modulePath) {
      return this.getMethodsForWithinFromWorkspace();
    }
    if (mechanism.className in this.mechanismClassNameToModuleContent) {
      return this.mechanismClassNameToModuleContent[mechanism.className].getMethods();
    }
    throw new Error('getMethodsFromMechanism: mechanism not found: ' + mechanism.className);
  }

  public static getEditorForBlocklyWorkspace(workspace: Blockly.Workspace): Editor | null {
    if (workspace.id in Editor.workspaceIdToEditor) {
      return Editor.workspaceIdToEditor[workspace.id];
    }

    // If the workspace id was not found, it might be because the workspace is associated with a
    // block mutator's flyout. Try this workspaces's root workspace.
    const rootWorkspace = workspace.getRootWorkspace();
    if (rootWorkspace &&
        rootWorkspace.id in Editor.workspaceIdToEditor) {
      return Editor.workspaceIdToEditor[rootWorkspace.id];
    }

    console.error('getEditorForBlocklyWorkspace: workspace with id ' + workspace.id + ' is not associated with an editor.');
    return null;
  }

  public static getEditorForBlocklyWorkspaceId(workspaceId: string): Editor | null {
    const workspace = Blockly.Workspace.getById(workspaceId);
    return workspace ? Editor.getEditorForBlocklyWorkspace(workspace) : null;
  }

  public static getEditorForModulePath(modulePath: string): Editor | undefined {
    return Editor.modulePathToEditor[modulePath];
  }

  /**
   * Captures this editor's live workspace state, lets the caller mutate it, and reloads the
   * workspace from the mutated state. This is how code outside of the workspace can change
   * blocks that a live editor is showing.
   * Returns false if this editor has been abandoned.
   */
  public reloadWithMutatedBlocks(mutate: (blocks: {[key: string]: any}) => void): boolean {
    if (!this.blocklyWorkspace.rendered) {
      // This editor has been abandoned.
      return false;
    }
    const currentBlocks = Blockly.serialization.workspaces.save(this.blocklyWorkspace);
    mutate(currentBlocks);
    return this.reloadWithBlocks(currentBlocks);
  }

  /**
   * Replaces the blocks in this editor's live workspace with the given blocks and reloads the
   * workspace. Returns false if this editor has been abandoned.
   */
  public reloadWithBlocks(currentBlocks: {[key: string]: any}): boolean {
    if (!this.blocklyWorkspace.rendered) {
      // This editor has been abandoned.
      return false;
    }
    const tempContentText = storageModuleContent.makeModuleContentText(
        this.module, currentBlocks);
    const tempContent = storageModuleContent.parseModuleContentText(tempContentText);

    // Remove the existing change listener before reloading to avoid double-registration.
    if (this.bindedOnChange) {
      this.blocklyWorkspace.removeChangeListener(this.bindedOnChange);
      this.bindedOnChange = null;
    }
    this.modulePathToModuleContent[this.modulePath] = tempContent;
    this.loadModuleBlocks();
    return true;
  }

  /**
   * Replaces the cached content for the given mechanism. Call this after changing a mechanism
   * module so that the blocks in this editor's workspace see the change. In particular,
   * mrc_mechanism blocks rebuild their argument sockets from getAllComponentsFromMechanism.
   */
  public setMechanismModuleContent(
      mechanismClassName: string, moduleContent: storageModuleContent.ModuleContent): void {
    this.mechanismClassNameToModuleContent[mechanismClassName] = moduleContent;
  }

  /**
   * Adds a newly-created mechanism to this robot editor's live workspace by serializing
   * the current workspace state, injecting the mechanism block JSON, and reloading.
   * Should only be called on the robot editor.
   */
  public incorporateNewMechanism(mechanism: storageModule.Mechanism): void {
    if (this.module.moduleType !== storageModule.ModuleType.ROBOT) {
      return;
    }
    if (!this.blocklyWorkspace.rendered) {
      return;
    }

    // Register the mechanism in mechanismClassNameToModuleContent so checkMechanism can find it
    // during the reload (via getAllComponentsFromMechanism). Note: we must NOT push to
    // this.mechanisms here because it references the same array as project.mechanisms, which
    // already contains the new mechanism from addModuleToProject — pushing again would duplicate it.
    const emptyContent = storageModuleContent.parseModuleContentText(
        storageModuleContent.newMechanismContent(this.projectName, mechanism.className));
    this.mechanismClassNameToModuleContent[mechanism.className] = emptyContent;

    this.reloadWithMutatedBlocks((blocks) => {
      mrcAddMechanismBlockToRobotBlocks(blocks, mechanism);
    });
  }

  private setPasteLocation(): void {
    const copyData = Blockly.clipboard.getLastCopiedData();
    if (copyData && copyData.paster === 'block') {
      const blockCopyData = copyData as Blockly.clipboard.BlockCopyData;
      if (blockCopyData.blockState) {
        const metrics = this.blocklyWorkspace.getMetrics();
        const center = new Blockly.utils.Coordinate(
            metrics.viewLeft + metrics.viewWidth / 2,
            metrics.viewTop + metrics.viewHeight / 2);
        blockCopyData.blockState.x = center.x;
        blockCopyData.blockState.y = center.y;
        Blockly.clipboard.setLastCopiedLocation(center);
      }
    }
  }
}

/**
 * Returns all of the components (including private components) of a module, as text, for finding
 * out whether they have changed.
 */
function getAllComponentsText(moduleContentText: string): string {
  const moduleContent = storageModuleContent.parseModuleContentText(moduleContentText);
  return JSON.stringify([...moduleContent.getComponents(), ...moduleContent.getPrivateComponents()]);
}
