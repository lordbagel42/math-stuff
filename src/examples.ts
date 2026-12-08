export const examples: { name: string; code: string }[] = [
  {
    name: "Docking path",
    code: `# Slide the payload in a straight line from (4, 10) to the docking port.
import math
import arm

L = 8.5                # link length [m]
speed = 0.05           # payload speed along the path [m/s] (5 cm/s)
start = (4.0, 10.0)    # where the payload starts [m]
port = (13.6, 4.24)    # the docking port [m]
dt = 0.01              # small time step for numerical speeds [s]

length = math.dist(start, port)   # path length [m]
trip_time = length / speed        # time to reach the port [s]


def path(t):
    """Where the payload should be at time t [s]: straight line, steady speed."""
    fraction = speed * t / length
    x = start[0] + (port[0] - start[0]) * fraction
    y = start[1] + (port[1] - start[1]) * fraction
    return x, y


def angles(x, y):
    """Inverse kinematics (A-3): payload position -> joint angles [degrees]."""
    r = math.hypot(x, y)               # shoulder-to-payload distance [m]
    alpha = math.acos(r / (2 * L))     # radians
    beta = math.atan2(y, x)            # radians
    theta1 = beta - alpha
    theta2 = 2 * alpha
    return math.degrees(theta1), math.degrees(theta2)


def joint_speeds(t):
    """Numerical joint speeds: angles at t and t + dt, then divide [deg/s]."""
    theta1_now, theta2_now = angles(*path(t))
    theta1_next, theta2_next = angles(*path(t + dt))
    return (theta1_next - theta1_now) / dt, (theta2_next - theta2_now) / dt


def exact_speeds(t):
    """Exact joint speeds: the chain rule run backwards (A-4) [deg/s]."""
    theta1, theta2 = (math.radians(a) for a in angles(*path(t)))
    x_speed = speed * (port[0] - start[0]) / length   # x' [m/s]
    y_speed = speed * (port[1] - start[1]) / length   # y' [m/s]
    c1, s1 = math.cos(theta1), math.sin(theta1)
    c12, s12 = math.cos(theta1 + theta2), math.sin(theta1 + theta2)
    bottom = L * math.sin(theta2)      # blows up when the arm is straight
    speed1 = (x_speed * c12 + y_speed * s12) / bottom
    speed2 = -(x_speed * (c1 + c12) + y_speed * (s1 + s12)) / bottom
    return math.degrees(speed1), math.degrees(speed2)


# Check ourselves against the worksheet values.
for t in (0, 120):
    numeric = joint_speeds(t)
    exact = exact_speeds(t)
    for name, n, e in zip(("theta1'", "theta2'"), numeric, exact):
        off = abs(n - e) / abs(e) * 100
        print(f"t={t:>3} s  {name}: numerical {n:+.4f} deg/s, exact {e:+.4f} deg/s, off by {off:.2f}%")

# Draw the scene, then record the arm along the whole path.
arm.title("Docking the payload at 5 cm/s", "Joint speeds")
arm.line(*start, *port, label="docking path")
arm.point(*port, label="port")

frames = 448                     # number of animation frames
for i in range(frames + 1):
    t = trip_time * i / frames
    arm.set_angles(*angles(*path(t)))
    speed1, speed2 = joint_speeds(t)
    arm.plot("shoulder θ1'", speed1, "°/s")
    arm.plot("elbow θ2'", speed2, "°/s")
    if i < frames:
        arm.wait(trip_time / frames)

print(f"Path {length:.3f} m long, {trip_time:.1f} s at {speed * 100:.0f} cm/s")
`,
  },
  {
    name: "Wave hello",
    code: `# The smallest program: point the joints and let time pass.
import arm

arm.title("Hello!")
arm.set_angles(90, 0)        # shoulder straight up, elbow straight [degrees]
arm.wait(0.5)                # hold still for half a second

for wave in range(3):
    arm.move(45, 50, 0.6)    # turn to new angles over 0.6 s
    arm.move(85, 50, 0.6)

arm.move(90, 0, 0.6)
print("Tip ended at", arm.tip())
`,
  },
  {
    name: "Stretch: straight arm",
    code: `# Push the payload straight out along the x-axis toward r = 17 m.
# The elbow speed climbs because L sin(theta2) goes to zero.
import math
import arm

L = 8.5            # link length [m]
speed = 0.05       # payload speed [m/s]
x_start = 12.0     # [m]
x_end = 16.999     # just short of full reach, 17 m
dt = 0.0001        # tiny step: near a straight arm the angles change fast [s]


def angles(x, y):
    """Inverse kinematics (A-3) [degrees]."""
    r = math.hypot(x, y)
    alpha = math.acos(r / (2 * L))
    beta = math.atan2(y, x)
    return math.degrees(beta - alpha), math.degrees(2 * alpha)


def position(t):
    return x_start + speed * t, 0.0


trip_time = (x_end - x_start) / speed
arm.title("Reaching straight out", "Elbow speed blows up")
arm.line(x_start, 0, 17, 0, label="path")

frames = 400
for i in range(frames + 1):
    t = trip_time * i / frames
    theta1, theta2 = angles(*position(t))
    arm.set_angles(theta1, theta2)
    elbow_speed = (angles(*position(t + dt))[1] - theta2) / dt   # [deg/s]
    arm.plot("elbow speed |θ2'|", abs(elbow_speed), "°/s")
    if i < frames:
        arm.wait(trip_time / frames)

for x in (12, 16.9, 16.999):
    t = (x - x_start) / speed
    rate = (angles(*position(t))[1] - angles(*position(t - dt))[1]) / dt
    print(f"at {x} m the elbow turns at {abs(rate):.2f} deg/s")
`,
  },
];
