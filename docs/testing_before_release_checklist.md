Before making a new release, make sure this all works on systemcore

# New items
* [ ] Made a new project
* [ ] Added an opmode "Auto" from the + next to Tabs
* [ ] Added a mechanism "Arm" from the + next to Tabs
# Using robot
* [ ] Added a component to the Robot
* [ ] Verified that the Arm shows up as my_arm in the robot
* [ ] Verified that when editing an OpMode, the component shows up in the toolbox Robot -> Components ->
* [ ] Verified that when editing an OpMode, the mechanism shows up in the toolbox Robot -> Mechanisms -> my_arm
# Mechanisms
* [ ] Added a public component to the mechanism
* [ ] Added a private component to the mechanism
* [ ] Verified that in the Robot, the public component (and not the private one) shows up in the toolbox
# Deploy
* [ ] Deployed the code to the robot
* [ ] Verified that it shows up with Teleop on the Driver Station
* [ ] Ran Teleop and verified there were no errors
# Libraries
* [ ] Built Blocks Demo Library in [systemcore-blocks-libraries](https://github.com/wpilibsuite/systemcore-blocks-libraries) with `tools/build.sh examples/blocks_lib_demo` and uploaded it from Libraries...
* [ ] Verified that in the Robot, LimitSwitch and Gripper show up in Components -> + Component -> Blocks Demo Library, added a Gripper, and verified its methods show up in the toolbox
* [ ] Verified that the Gripper block, its method blocks, and its component reference block have a spot of the library's color at the start, whose tooltip names the library and its version
* [ ] Unchecked Components -> Gripper in the Libraries dialog and verified that Gripper disappears from + Component -> Blocks Demo Library but the Gripper already in the Robot has no warning
* [ ] Removed the library and verified that the block in the OpMode shows a warning naming the library and its version and an outlined spot with no color, and that Deploy lists them too
* [ ] Reloaded the page and verified that the Missing Libraries dialog lists the library, and that Add Library... opens Libraries...
# Versions (test with and without the backend)
* [ ] From Manage -> Versions, create a version with a description and one without. They're listed newest first
* [ ] To Robot, change what port a component is on and delete the gripper
* [ ] In Auto, move the opmode details box without making a change
* [ ] Look at compare versions, and make sure that the diff is correct
* [ ] Restore the version made and make sure that it is restored