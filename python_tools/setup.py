# Copyright (c) FIRST and other WPILib contributors.

"""The rest of the configuration is in pyproject.toml.

The dependencies are read here, because pyproject.toml can't refer to a file in another directory and
the version of robotpy should only be in packaging/cacheRequirements.txt.

@author alan@porpoiseful.com (Alan Smith)
"""

# Python Standard Library
import pathlib

# setuptools
import setuptools

_REQUIREMENTS_FILE = (
    pathlib.Path(__file__).resolve().parent.parent / 'packaging' / 'cacheRequirements.txt')


def _readRequirements() -> list[str]:
  lines = [line.split('#')[0].strip() for line in _REQUIREMENTS_FILE.read_text().splitlines()]
  return [line for line in lines if line]


setuptools.setup(install_requires=_readRequirements())
