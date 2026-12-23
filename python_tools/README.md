# Python Tools

## To generate JSON for the robotpy modules and classes:

The following instructions work on macOS Sonoma 14.6.1.

### Setup
    1. cd <your repo>/python_tools
    1. python3.12 -m venv ./venv
    1. source venv/bin/activate
    1. python3.12 -m pip install -r requirements.txt
    1. deactivate

### To Regenerate robotpy_data.json
    1. cd <your repo>/python_tools
    1. source venv/bin/activate
    1. python3.12 generate_json.py --output_directory=../frontend/blocks/utils
    1. deactivate

### To Regenerate first_ds_hids.json
This is the description of the controllers (buttons, axes, rumble and LED support) that the gamepad
blocks are built from. `generate_gamepads.py` gets it from the mostrobotpy tag that matches the
version of robotpy in `packaging/cacheRequirements.txt`, so run it after changing that version.
It only needs the standard library and absl.

    1. cd <your repo>/python_tools
    1. source venv/bin/activate
    1. python3.12 generate_gamepads.py --output_directory=../frontend/types/hid_devices
    1. deactivate

### Generating third party libraries

`JsonGenerator.writeBlocksLibFiles` in json_util.py writes the `components/` and `python_data/` of
a third party library from Python modules. The REV Robotics library in
[systemcore-blocks-libraries](https://github.com/wpilibsuite/systemcore-blocks-libraries) uses it.

That repo installs these modules with pip from a release tag of this repo, using `pyproject.toml`
and `setup.py`, so changes to `writeBlocksLibFiles`, `createArgData`, `component.Component`, or
`getRobotPyModules` affect it the next time it updates to a new release.

### To run tests
    1. cd <your repo>/python_tools
    1. source venv/bin/activate
    1. pytest ../runtime_python/
    1. deactivate
