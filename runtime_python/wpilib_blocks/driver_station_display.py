# Copyright (c) FIRST and other WPILib contributors.

# This is the class used for displaying data on the driver station.

import wpilib
import wpiutil
from . import color as color_utils


def _colorPrefixedLine(color: wpiutil.Color, line: str) -> str:
    if color is None:
        return str(line)
    return color_utils.get_ansi(color) + str(line)


class DriverStationDisplay:
    # The docstrings are in pybind11's format for overloaded functions, so that
    # python_tools/generate_json.py makes a block for each signature. They must not be indented.

    @staticmethod
    def add_line(*args) -> None:
        """add_line(*args, **kwargs)
Overloaded function.

1. add_line(line: str) -> None

2. add_line(color: wpiutil.Color, line: str) -> None
"""
        *color, line = args
        wpilib.DriverStationDisplay.add_line(
            _colorPrefixedLine(color[0] if color else None, line))

    @staticmethod
    def add_data(caption: str, *args) -> None:
        """add_data(*args, **kwargs)
Overloaded function.

1. add_data(caption: str, data: object) -> None

2. add_data(caption: str, color: wpiutil.Color, data: object) -> None
"""
        *color, data = args
        wpilib.DriverStationDisplay.add_data(
            caption, _colorPrefixedLine(color[0] if color else None, str(data)))
