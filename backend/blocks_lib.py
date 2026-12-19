# Copyright (c) FIRST and other WPILib contributors.

"""
Support for third party .blocks_lib libraries.

A .blocks_lib file is a zip file containing:
    metadata.json   - information about the library (see REQUIRED_METADATA_FIELDS)
    wheels/*.whl    - python wheels that are installed on the robot when a project uses the library
    toolboxes/*.json - blockly toolbox categories, or flyout toolboxes whose blocks go directly in
                       the library's category, that are added to the toolbox
    components/*.json - optional component classes that are added to the components toolbox
    python_data/*.json - optional python modules and classes, in the format of the generated
                         robotpy_data.json, that the library's blocks and components use
    python_toolbox.json - optional list of the python modules and classes, from components/ and
                          python_data/, that the frontend makes toolbox categories for
    samples/<SampleName>/*.json - optional sample projects that are shown with the built-in samples
    locales/<language>.json - optional translations for the strings that are shown to the user

Installed libraries are extracted to <libraries_dir>/<name>/.

This module only uses the standard library so that it can be unit tested without flask.
"""

# Standard library imports
import json
import os
import re
import shutil
import tempfile
import zipfile
from typing import Any, Dict, List, Optional, Set

METADATA_FILE = 'metadata.json'
PYTHON_TOOLBOX_FILE = 'python_toolbox.json'
WHEELS_DIR = 'wheels'
TOOLBOXES_DIR = 'toolboxes'
COMPONENTS_DIR = 'components'
PYTHON_DATA_DIR = 'python_data'
SAMPLES_DIR = 'samples'
LOCALES_DIR = 'locales'

# The locale that has to have every message, and that is used when a message isn't translated.
DEFAULT_LOCALE = 'en'

# The files in a sample are the files of a project, plus an optional description.json.
SAMPLE_PROJECT_INFO_FILE = 'project.info.json'
SAMPLE_DESCRIPTION_FILE = 'description.json'
SAMPLE_ROBOT_FILE = 'Robot.robot.json'

SUPPORTED_FORMAT_VERSIONS = [1]

# Maps each required metadata field to its python type.
REQUIRED_METADATA_FIELDS = {
    'formatVersion': int,
    'name': str,
    'version': str,
    'author': str,
    'summary': str,
    'details': str,
    'blocksVersion': str,
}

# Library names are used as directory names, so keep them simple.
LIBRARY_NAME_PATTERN = re.compile(r'^[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$')

# See https://packaging.python.org/en/latest/specifications/binary-distribution-format/
WHEEL_FILENAME_PATTERN = re.compile(
    r'^(?P<name>[A-Za-z0-9_.]+)-(?P<version>[^-]+)(-\d[^-]*)?-[^-]+-[^-]+-[^-]+\.whl$')

JSON_FILENAME_PATTERN = re.compile(r'^[A-Za-z0-9_.-]+\.json$')

# Sample names are used as project names, and sample files as project files. See
# frontend/storage/names.ts.
SAMPLE_NAME_PATTERN = re.compile(r'^[A-Z][A-Za-z0-9_]*$')
SAMPLE_MODULE_FILENAME_PATTERN = re.compile(r'^[A-Z][A-Za-z0-9_]*\.(robot|mechanism|opmode)\.json$')

LOCALE_FILENAME_PATTERN = re.compile(r'^[a-z]{2,3}(-[A-Za-z0-9]+)?\.json$')

# A string that is exactly %{KEY} is a reference to a message in the library's locale files. KEY is
# a dotted path into the JSON, like the keys in the app's locale files.
REFERENCE_PATTERN = re.compile(r'^%\{([A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*)\}$')

COLOR_PATTERN = re.compile(r'^#[0-9A-Fa-f]{6}$')

IMPORT_PATTERN = re.compile(r'^\s*(?:from|import)\s+([A-Za-z_][A-Za-z0-9_]*)', re.MULTILINE)


class BlocksLibError(Exception):
    """Raised when a .blocks_lib file or installed library is not valid."""


def _find_root_prefix(names: List[str]) -> str:
    """Returns the prefix of the directory in the zip that contains metadata.json.

    Most files will have metadata.json at the top level, but zipping a folder (for example with
    Finder or Explorer) puts everything inside a single top level directory, so allow that too.
    """
    if METADATA_FILE in names:
        return ''
    candidates = [n for n in names
                  if n.endswith('/' + METADATA_FILE) and n.count('/') == 1
                  and not n.startswith('__MACOSX/')]
    if len(candidates) == 1:
        return candidates[0][:-len(METADATA_FILE)]
    raise BlocksLibError(f'{METADATA_FILE} was not found in the library')


def validate_metadata(metadata: Any) -> Dict[str, Any]:
    """Checks that the metadata has the required fields and returns it."""
    if not isinstance(metadata, dict):
        raise BlocksLibError(f'{METADATA_FILE} must contain a JSON object')
    for field, field_type in REQUIRED_METADATA_FIELDS.items():
        value = metadata.get(field)
        # bool is a subclass of int, so exclude it explicitly.
        if not isinstance(value, field_type) or isinstance(value, bool):
            raise BlocksLibError(
                f'{METADATA_FILE} is missing "{field}" or it is not a {field_type.__name__}')
    if metadata['formatVersion'] not in SUPPORTED_FORMAT_VERSIONS:
        raise BlocksLibError(f'Unsupported formatVersion {metadata["formatVersion"]}')
    if not LIBRARY_NAME_PATTERN.match(metadata['name']):
        raise BlocksLibError(f'Invalid library name "{metadata["name"]}"')
    if 'displayName' in metadata and not isinstance(metadata['displayName'], str):
        raise BlocksLibError(f'"displayName" in {METADATA_FILE} must be a str')
    if 'color' in metadata and (
            not isinstance(metadata['color'], str) or not COLOR_PATTERN.match(metadata['color'])):
        raise BlocksLibError(f'"color" in {METADATA_FILE} must be a color like "#1E88E5"')
    return metadata


def validate_toolbox(toolbox: Any, filename: str) -> None:
    """Checks that the toolbox is a blockly category or a flyout toolbox without categories."""
    if isinstance(toolbox, dict) and toolbox.get('kind') == 'flyoutToolbox':
        contents = toolbox.get('contents')
        if not isinstance(contents, list) or any(
                not isinstance(item, dict) or item.get('kind') == 'category' for item in contents):
            raise BlocksLibError(f'{filename} must have "contents" without any categories')
        return
    if not isinstance(toolbox, dict) or toolbox.get('kind') != 'category':
        raise BlocksLibError(
            f'{filename} must contain a JSON object with "kind": "category" or "kind": "flyoutToolbox"')
    if not isinstance(toolbox.get('name'), str) or not toolbox['name']:
        raise BlocksLibError(f'{filename} must have a "name"')


def _validate_class(class_data: Any, where: str) -> None:
    """Checks that class_data is a class in the format of the generated python data."""
    if not isinstance(class_data, dict):
        raise BlocksLibError(f'{where} must contain a JSON object')
    module_name = class_data.get('moduleName')
    class_name = class_data.get('className')
    if (not isinstance(module_name, str) or not module_name or not isinstance(class_name, str)
            or not class_name.startswith(module_name + '.')):
        raise BlocksLibError(
            f'{where} must have a "moduleName" and a "className" that starts with the moduleName')
    for field in ['constructors', 'instanceMethods', 'staticMethods', 'instanceVariables',
                  'classVariables', 'enums']:
        if field in class_data and not isinstance(class_data[field], list):
            raise BlocksLibError(f'"{field}" in {where} must be an array')


def validate_component(component: Any, filename: str) -> None:
    """Checks that the component is a class in the format of the generated python data."""
    _validate_class(component, filename)
    constructors = component.get('constructors')
    if not isinstance(constructors, list) or not any(
            isinstance(c, dict) and c.get('isComponent') is True
            and isinstance(c.get('componentArgs'), list) for c in constructors):
        raise BlocksLibError(
            f'{filename} must have a constructor with "isComponent": true and "componentArgs"')


def validate_python_data(python_data: Any, filename: str) -> None:
    """Checks that the python data is in the format of the generated robotpy_data.json."""
    if not isinstance(python_data, dict):
        raise BlocksLibError(f'{filename} must contain a JSON object')
    for field in ['modules', 'classes']:
        if field in python_data and not isinstance(python_data[field], list):
            raise BlocksLibError(f'"{field}" in {filename} must be an array')
    for index, module in enumerate(python_data.get('modules', [])):
        where = f'modules[{index}] in {filename}'
        if not isinstance(module, dict):
            raise BlocksLibError(f'{where} must contain a JSON object')
        if not isinstance(module.get('moduleName'), str) or not module['moduleName']:
            raise BlocksLibError(f'{where} must have a "moduleName"')
        for field in ['functions', 'moduleVariables', 'enums']:
            if field in module and not isinstance(module[field], list):
                raise BlocksLibError(f'"{field}" in {where} must be an array')
    for index, class_data in enumerate(python_data.get('classes', [])):
        _validate_class(class_data, f'classes[{index}] in {filename}')
    aliases = python_data.get('aliases', {})
    if not isinstance(aliases, dict) or not all(
            isinstance(value, str) for value in aliases.values()):
        raise BlocksLibError(f'"aliases" in {filename} must be an object whose values are strings')
    subclasses = python_data.get('subclasses', {})
    if not isinstance(subclasses, dict) or not all(
            isinstance(value, list) and all(isinstance(name, str) for name in value)
            for value in subclasses.values()):
        raise BlocksLibError(
            f'"subclasses" in {filename} must be an object whose values are arrays of strings')


def validate_python_toolbox(python_toolbox: Any, components: Dict[str, Any],
                            python_data: Dict[str, Any]) -> List[str]:
    """Checks that the shownCategories are the names of modules and classes in the library, and
    returns them."""
    shown_categories = (
        python_toolbox.get('shownCategories') if isinstance(python_toolbox, dict) else None)
    if not isinstance(shown_categories, list) or not all(
            isinstance(name, str) for name in shown_categories):
        raise BlocksLibError(
            f'{PYTHON_TOOLBOX_FILE} must contain a JSON object with "shownCategories", '
            'an array of strings')
    names = {component['className'] for component in components.values()}
    for data in python_data.values():
        names.update(module['moduleName'] for module in data.get('modules', []))
        names.update(class_data['className'] for class_data in data.get('classes', []))
    for name in shown_categories:
        if name not in names:
            raise BlocksLibError(
                f'"{name}" in {PYTHON_TOOLBOX_FILE} is not a module or class in '
                f'{COMPONENTS_DIR}/ or {PYTHON_DATA_DIR}/')
    return shown_categories


def is_sample_filename(filename: str) -> bool:
    """Returns True if the file is one of the files that is used in a sample."""
    return (filename in (SAMPLE_PROJECT_INFO_FILE, SAMPLE_DESCRIPTION_FILE)
            or SAMPLE_MODULE_FILENAME_PATTERN.match(filename) is not None)


def validate_samples(samples: Dict[str, Dict[str, Any]]) -> None:
    """Checks that each sample has the files that every project has."""
    for sample_name, files in samples.items():
        for filename in (SAMPLE_PROJECT_INFO_FILE, SAMPLE_ROBOT_FILE):
            if filename not in files:
                raise BlocksLibError(f'{SAMPLES_DIR}/{sample_name} must have a {filename} file')
        for filename, content in files.items():
            if not isinstance(content, dict):
                raise BlocksLibError(
                    f'{SAMPLES_DIR}/{sample_name}/{filename} must contain a JSON object')


def validate_locale(messages: Any, filename: str) -> None:
    """Checks that the locale is an object whose values are strings or nested objects."""
    def check(value: Any) -> bool:
        return isinstance(value, str) or (
            isinstance(value, dict) and all(check(child) for child in value.values()))
    if not isinstance(messages, dict) or not check(messages):
        raise BlocksLibError(
            f'{filename} must contain a JSON object whose values are strings or objects')


def lookup_message(messages: Optional[Dict[str, Any]], key: str) -> Optional[str]:
    """Returns the message with the given dotted key, or None if there isn't one."""
    value: Any = messages
    for part in key.split('.'):
        if not isinstance(value, dict):
            return None
        value = value.get(part)
    return value if isinstance(value, str) else None


def _find_translatable_strings(value: Any, found: List[str]) -> None:
    """Adds the strings that can be translated: the "name" of each category, the "text" of each
    label, and every "tooltip"."""
    if isinstance(value, list):
        for item in value:
            _find_translatable_strings(item, found)
    elif isinstance(value, dict):
        for key, child in value.items():
            if isinstance(child, str):
                if (key == 'tooltip' or (key == 'name' and value.get('kind') == 'category')
                        or (key == 'text' and value.get('kind') == 'label')):
                    found.append(child)
            else:
                _find_translatable_strings(child, found)


def get_referenced_keys(metadata: Dict[str, Any], toolboxes: Dict[str, Any],
                        components: Dict[str, Any], samples: Dict[str, Dict[str, Any]]) -> Set[str]:
    """Returns the keys of the messages that the library refers to."""
    strings = [metadata.get('displayName'), metadata.get('summary'), metadata.get('details')]
    translatable: List[str] = []
    _find_translatable_strings(toolboxes, translatable)
    _find_translatable_strings(components, translatable)
    strings.extend(translatable)
    for files in samples.values():
        description = files.get(SAMPLE_DESCRIPTION_FILE)
        if isinstance(description, dict):
            strings.append(description.get('description'))
            if isinstance(description.get('tags'), list):
                strings.extend(description['tags'])
    keys: Set[str] = set()
    for text in strings:
        if isinstance(text, str):
            m = REFERENCE_PATTERN.match(text)
            if m:
                keys.add(m.group(1))
    return keys


def validate_references(referenced_keys: Set[str], locales: Dict[str, Any]) -> None:
    """Checks that every message the library refers to is in the default locale."""
    default_messages = locales.get(DEFAULT_LOCALE)
    for key in sorted(referenced_keys):
        if default_messages is None:
            raise BlocksLibError(
                f'The library refers to the message "{key}", but it doesn\'t have '
                f'{LOCALES_DIR}/{DEFAULT_LOCALE}.json')
        if lookup_message(default_messages, key) is None:
            raise BlocksLibError(f'"{key}" is missing from {LOCALES_DIR}/{DEFAULT_LOCALE}.json')


def parse_wheel_filename(filename: str) -> Optional[Dict[str, str]]:
    """Returns the distribution name and version of a wheel, or None if it isn't a wheel."""
    m = WHEEL_FILENAME_PATTERN.match(filename)
    if not m:
        return None
    return {'name': m.group('name'), 'version': m.group('version')}


def get_wheel_top_level_modules(wheel_path: str) -> List[str]:
    """Returns the names of the top level python packages and modules in a wheel."""
    modules: Set[str] = set()
    with zipfile.ZipFile(wheel_path, 'r') as wheel:
        for name in wheel.namelist():
            top = name.split('/', 1)[0]
            if top.endswith('.dist-info') or top.endswith('.data'):
                continue
            if '/' not in name:
                if not top.endswith('.py'):
                    continue
                top = top[:-len('.py')]
            if top.isidentifier():
                modules.add(top)
    return sorted(modules)


def extract_blocks_lib(zip_path: str, dest_dir: str) -> Dict[str, Any]:
    """Validates the .blocks_lib file at zip_path and extracts it to dest_dir.

    Only metadata.json, python_toolbox.json, wheels/*.whl, toolboxes/*.json, components/*.json,
    python_data/*.json, locales/<language>.json, and the project files in samples/<SampleName>/ are
    extracted; anything else in the zip is ignored. Returns the metadata.
    """
    try:
        with zipfile.ZipFile(zip_path, 'r') as zf:
            names = zf.namelist()
            prefix = _find_root_prefix(names)
            try:
                metadata = json.loads(zf.read(prefix + METADATA_FILE).decode('utf-8'))
            except (ValueError, UnicodeDecodeError) as e:
                raise BlocksLibError(f'{METADATA_FILE} is not valid JSON: {e}')
            validate_metadata(metadata)

            os.makedirs(os.path.join(dest_dir, WHEELS_DIR), exist_ok=True)
            os.makedirs(os.path.join(dest_dir, TOOLBOXES_DIR), exist_ok=True)
            os.makedirs(os.path.join(dest_dir, COMPONENTS_DIR), exist_ok=True)
            with open(os.path.join(dest_dir, METADATA_FILE), 'w', encoding='utf-8') as f:
                json.dump(metadata, f, indent=2)

            json_file_count = 0
            samples: Dict[str, Dict[str, Any]] = {}
            toolboxes: Dict[str, Any] = {}
            components: Dict[str, Any] = {}
            python_data: Dict[str, Any] = {}
            python_toolbox: Any = None
            has_python_toolbox = False
            locales: Dict[str, Any] = {}
            for name in names:
                if not name.startswith(prefix):
                    continue
                relative = name[len(prefix):]
                parts = relative.split('/')
                # Because the directory and file names are checked against patterns that don't
                # allow '/' or '..', we never write outside of dest_dir.
                if len(parts) == 3 and parts[0] == SAMPLES_DIR:
                    _, sample_name, filename = parts
                    if not SAMPLE_NAME_PATTERN.match(sample_name) or not is_sample_filename(filename):
                        continue
                    try:
                        content = json.loads(zf.read(name).decode('utf-8'))
                    except (ValueError, UnicodeDecodeError) as e:
                        raise BlocksLibError(f'{relative} is not valid JSON: {e}')
                    samples.setdefault(sample_name, {})[filename] = content
                    continue
                if relative == PYTHON_TOOLBOX_FILE:
                    try:
                        python_toolbox = json.loads(zf.read(name).decode('utf-8'))
                    except (ValueError, UnicodeDecodeError) as e:
                        raise BlocksLibError(f'{relative} is not valid JSON: {e}')
                    has_python_toolbox = True
                    continue
                # Other files are only used if they are directly inside wheels/, toolboxes/,
                # components/, python_data/, or locales/.
                if len(parts) != 2:
                    continue
                directory, filename = parts
                if directory == WHEELS_DIR:
                    if not filename.endswith('.whl'):
                        continue
                    if not parse_wheel_filename(filename):
                        raise BlocksLibError(f'Invalid wheel filename "{filename}"')
                    with zf.open(name) as src, open(
                            os.path.join(dest_dir, WHEELS_DIR, filename), 'wb') as dst:
                        shutil.copyfileobj(src, dst)
                elif directory == LOCALES_DIR:
                    if not LOCALE_FILENAME_PATTERN.match(filename):
                        continue
                    try:
                        content = json.loads(zf.read(name).decode('utf-8'))
                    except (ValueError, UnicodeDecodeError) as e:
                        raise BlocksLibError(f'{relative} is not valid JSON: {e}')
                    validate_locale(content, relative)
                    locales[filename[:-len('.json')]] = content
                elif directory in (TOOLBOXES_DIR, COMPONENTS_DIR, PYTHON_DATA_DIR):
                    if not JSON_FILENAME_PATTERN.match(filename):
                        continue
                    try:
                        content = json.loads(zf.read(name).decode('utf-8'))
                    except (ValueError, UnicodeDecodeError) as e:
                        raise BlocksLibError(f'{relative} is not valid JSON: {e}')
                    if directory == TOOLBOXES_DIR:
                        validate_toolbox(content, relative)
                        toolboxes[filename] = content
                        json_file_count += 1
                    elif directory == COMPONENTS_DIR:
                        validate_component(content, relative)
                        components[filename] = content
                        json_file_count += 1
                    else:
                        # Python data is only used by the library's blocks and components, so it
                        # doesn't count as something the library adds.
                        validate_python_data(content, relative)
                        python_data[filename] = content
                        os.makedirs(os.path.join(dest_dir, PYTHON_DATA_DIR), exist_ok=True)
                    with open(os.path.join(dest_dir, directory, filename), 'w',
                              encoding='utf-8') as f:
                        json.dump(content, f)
            shown_categories: List[str] = []
            if has_python_toolbox:
                shown_categories = validate_python_toolbox(python_toolbox, components, python_data)
                with open(os.path.join(dest_dir, PYTHON_TOOLBOX_FILE), 'w', encoding='utf-8') as f:
                    json.dump({'shownCategories': shown_categories}, f)
            if json_file_count == 0 and not samples and not shown_categories:
                raise BlocksLibError(
                    f'The library must contain at least one {TOOLBOXES_DIR}/*.json, '
                    f'{COMPONENTS_DIR}/*.json, or {SAMPLES_DIR}/<SampleName>/*.json file, '
                    f'or "shownCategories" in {PYTHON_TOOLBOX_FILE}')
            validate_samples(samples)
            validate_references(
                get_referenced_keys(metadata, toolboxes, components, samples), locales)
            if locales:
                os.makedirs(os.path.join(dest_dir, LOCALES_DIR), exist_ok=True)
                for language, messages in locales.items():
                    with open(os.path.join(dest_dir, LOCALES_DIR, language + '.json'), 'w',
                              encoding='utf-8') as f:
                        json.dump(messages, f, ensure_ascii=False)
            for sample_name, files in samples.items():
                sample_dir = os.path.join(dest_dir, SAMPLES_DIR, sample_name)
                os.makedirs(sample_dir, exist_ok=True)
                for filename, content in files.items():
                    with open(os.path.join(sample_dir, filename), 'w', encoding='utf-8') as f:
                        json.dump(content, f)
            return metadata
    except zipfile.BadZipFile:
        raise BlocksLibError('The library is not a valid zip file')


def install_blocks_lib(zip_path: str, libraries_dir: str) -> Dict[str, Any]:
    """Validates and installs the .blocks_lib file, replacing any library with the same name."""
    os.makedirs(libraries_dir, exist_ok=True)
    staging_dir = tempfile.mkdtemp(prefix='.staging-', dir=libraries_dir)
    try:
        metadata = extract_blocks_lib(zip_path, staging_dir)
        library_dir = os.path.join(libraries_dir, metadata['name'])
        if os.path.exists(library_dir):
            shutil.rmtree(library_dir)
        os.rename(staging_dir, library_dir)
        return load_library(library_dir)
    except Exception:
        shutil.rmtree(staging_dir, ignore_errors=True)
        raise


def _load_json_files(directory: str) -> Dict[str, Any]:
    """Returns the contents of the .json files in the directory, keyed by filename."""
    contents: Dict[str, Any] = {}
    if os.path.isdir(directory):
        for filename in sorted(os.listdir(directory)):
            if JSON_FILENAME_PATTERN.match(filename):
                with open(os.path.join(directory, filename), 'r', encoding='utf-8') as f:
                    contents[filename] = json.load(f)
    return contents


def load_library(library_dir: str) -> Dict[str, Any]:
    """Returns everything the frontend needs to know about an installed library."""
    with open(os.path.join(library_dir, METADATA_FILE), 'r', encoding='utf-8') as f:
        metadata = validate_metadata(json.load(f))

    toolboxes = _load_json_files(os.path.join(library_dir, TOOLBOXES_DIR))
    components = _load_json_files(os.path.join(library_dir, COMPONENTS_DIR))
    python_data = _load_json_files(os.path.join(library_dir, PYTHON_DATA_DIR))

    shown_categories: List[str] = []
    python_toolbox_path = os.path.join(library_dir, PYTHON_TOOLBOX_FILE)
    if os.path.exists(python_toolbox_path):
        with open(python_toolbox_path, 'r', encoding='utf-8') as f:
            shown_categories = json.load(f)['shownCategories']

    locales = {filename[:-len('.json')]: messages for filename, messages
               in _load_json_files(os.path.join(library_dir, LOCALES_DIR)).items()
               if LOCALE_FILENAME_PATTERN.match(filename)}

    samples: Dict[str, Dict[str, Any]] = {}
    samples_dir = os.path.join(library_dir, SAMPLES_DIR)
    if os.path.isdir(samples_dir):
        for sample_name in sorted(os.listdir(samples_dir)):
            sample_dir = os.path.join(samples_dir, sample_name)
            if SAMPLE_NAME_PATTERN.match(sample_name) and os.path.isdir(sample_dir):
                samples[sample_name] = _load_json_files(sample_dir)

    wheels: List[str] = []
    python_modules: Set[str] = set()
    wheels_dir = os.path.join(library_dir, WHEELS_DIR)
    if os.path.isdir(wheels_dir):
        for filename in sorted(os.listdir(wheels_dir)):
            if parse_wheel_filename(filename):
                wheels.append(filename)
                python_modules.update(
                    get_wheel_top_level_modules(os.path.join(wheels_dir, filename)))

    return {
        'metadata': metadata,
        'toolboxes': toolboxes,
        'components': components,
        'pythonData': python_data,
        'shownCategories': shown_categories,
        'samples': samples,
        'locales': locales,
        'wheels': wheels,
        'pythonModules': sorted(python_modules),
    }


def list_libraries(libraries_dir: str) -> List[Dict[str, Any]]:
    """Returns all of the installed libraries, sorted by name. Broken libraries are skipped."""
    libraries = []
    if not os.path.isdir(libraries_dir):
        return libraries
    for name in sorted(os.listdir(libraries_dir)):
        library_dir = os.path.join(libraries_dir, name)
        if name.startswith('.') or not os.path.isdir(library_dir):
            continue
        try:
            libraries.append(load_library(library_dir))
        except (OSError, ValueError, BlocksLibError):
            continue
    return libraries


def remove_library(name: str, libraries_dir: str) -> bool:
    """Removes the installed library. Returns False if there is no such library."""
    if not LIBRARY_NAME_PATTERN.match(name):
        return False
    library_dir = os.path.join(libraries_dir, name)
    if not os.path.isdir(library_dir):
        return False
    shutil.rmtree(library_dir)
    return True


def find_imported_modules(python_dir: str) -> Set[str]:
    """Returns the top level module names imported by the .py files in python_dir."""
    imported: Set[str] = set()
    for root, _, files in os.walk(python_dir):
        for filename in files:
            if filename.endswith('.py'):
                with open(os.path.join(root, filename), 'r', encoding='utf-8') as f:
                    imported.update(IMPORT_PATTERN.findall(f.read()))
    return imported


def get_requirements_for_deploy(
        python_dir: str, libraries_dir: str, pip_cache_dir: str) -> List[str]:
    """Returns the pinned requirements for the libraries used by the code in python_dir.

    The wheels for those libraries are copied into pip_cache_dir, which is where the robotpy
    installer looks for packages when deploying locally.
    """
    imported = find_imported_modules(python_dir)
    requirements: List[str] = []
    for library in list_libraries(libraries_dir):
        if not imported.intersection(library['pythonModules']):
            continue
        wheels_dir = os.path.join(libraries_dir, library['metadata']['name'], WHEELS_DIR)
        for wheel in library['wheels']:
            os.makedirs(pip_cache_dir, exist_ok=True)
            cached_wheel = os.path.join(pip_cache_dir, wheel)
            if not os.path.exists(cached_wheel):
                shutil.copyfile(os.path.join(wheels_dir, wheel), cached_wheel)
            parsed = parse_wheel_filename(wheel)
            requirement = f'{parsed["name"]}=={parsed["version"]}'
            if requirement not in requirements:
                requirements.append(requirement)
    return requirements
