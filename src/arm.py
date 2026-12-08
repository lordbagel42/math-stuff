"""The robot arm. Your program tells it where to point; the simulator
records every pose and plays them back as an animation you can save as a GIF.

Angles you pass in are in DEGREES. theta1 is the shoulder, measured from the
+x axis. theta2 is the elbow, measured from the first link.
"""

import math

L1 = 8.5  # shoulder-to-elbow link length [m]
L2 = 8.5  # elbow-to-tip link length [m]

_time = 0.0  # simulation clock [s]
_theta1 = 0.0  # shoulder angle [deg]
_theta2 = 0.0  # elbow angle [deg]
_frames = []  # recorded poses: (time, theta1, theta2)
_series = {}  # plotted values: name -> {"unit": str, "points": [(time, value)]}
_lines = []  # drawn lines: (x0, y0, x1, y1, label)
_points = []  # drawn points: (x, y, label)
_titles = {"arm": "Robot arm", "plot": "Values over time"}

_MAX_FRAMES = 20000  # stops runaway loops from freezing the playback
_MAX_PLOT_POINTS = 50000  # same, for plot() points


def _number(value, what):
    """Turn value into a float, or explain which call got a bad number."""
    number = float(value)
    if not math.isfinite(number):
        raise ValueError(f"{what} got {number}; it needs an ordinary finite number")
    return number


def links(length1, length2=None):
    """Set the link lengths in metres. links(8.5) makes both links 8.5 m."""
    global L1, L2
    L1 = _number(length1, "links()")
    L2 = L1 if length2 is None else _number(length2, "links()")


def set_angles(theta1, theta2):
    """Point the shoulder and elbow, in degrees. Records one frame."""
    global _theta1, _theta2
    _theta1, _theta2 = _number(theta1, "set_angles()"), _number(theta2, "set_angles()")
    if _frames and _frames[-1][0] == _time:
        _frames[-1] = (_time, _theta1, _theta2)  # same moment: replace it
    else:
        if len(_frames) >= _MAX_FRAMES:
            raise RuntimeError(f"Too many frames (over {_MAX_FRAMES}). Use a bigger time step.")
        _frames.append((_time, _theta1, _theta2))


def wait(seconds):
    """Let time pass. The arm holds its pose."""
    global _time
    seconds = _number(seconds, "wait()")
    if seconds < 0:
        raise ValueError("wait() needs a time of 0 or more seconds")
    _time += seconds


def move(theta1, theta2, seconds):
    """Turn both joints smoothly to new angles over the given time."""
    start1, start2 = _theta1, _theta2
    set_angles(start1, start2)  # record where the move starts
    steps = max(1, round(seconds * 20))  # 20 frames per second
    for i in range(1, steps + 1):
        wait(seconds / steps)
        fraction = i / steps
        set_angles(start1 + (theta1 - start1) * fraction, start2 + (theta2 - start2) * fraction)


def time():
    """The simulation clock, in seconds."""
    return _time


def angles():
    """The current (theta1, theta2), in degrees."""
    return _theta1, _theta2


def elbow():
    """Where the elbow is, (x, y) in metres. Forward kinematics, link 1 only."""
    t1 = math.radians(_theta1)
    return L1 * math.cos(t1), L1 * math.sin(t1)


def tip():
    """Where the tip is, (x, y) in metres. Forward kinematics (A-1)."""
    t1 = math.radians(_theta1)
    t12 = math.radians(_theta1 + _theta2)
    return L1 * math.cos(t1) + L2 * math.cos(t12), L1 * math.sin(t1) + L2 * math.sin(t12)


def plot(name, value, unit=""):
    """Add a point to the right-hand chart, at the current time."""
    value = _number(value, f"plot({name!r})")
    entry = _series.setdefault(str(name), {"unit": str(unit), "points": []})
    if len(entry["points"]) >= _MAX_PLOT_POINTS:
        raise RuntimeError(f"Too many points for plot({name!r}) (over {_MAX_PLOT_POINTS}). Plot less often.")
    entry["points"].append((_time, value))


def line(x0, y0, x1, y1, label=None):
    """Draw a straight line on the arm panel, in metres."""
    _lines.append((*(_number(v, "line()") for v in (x0, y0, x1, y1)), label))


def point(x, y, label=None):
    """Draw a dot on the arm panel, in metres."""
    _points.append((_number(x, "point()"), _number(y, "point()"), label))


def title(arm_title=None, plot_title=None):
    """Set the titles of the arm panel and the chart panel."""
    if arm_title is not None:
        _titles["arm"] = str(arm_title)
    if plot_title is not None:
        _titles["plot"] = str(plot_title)


def _reset():
    global L1, L2, _time, _theta1, _theta2
    L1 = L2 = 8.5
    _time = _theta1 = _theta2 = 0.0
    _frames.clear()
    _series.clear()
    _lines.clear()
    _points.clear()
    _titles.update({"arm": "Robot arm", "plot": "Values over time"})


def _recording():
    return {
        "L1": L1,
        "L2": L2,
        "end": _time,
        "frames": [list(f) for f in _frames],
        "series": [{"name": n, "unit": s["unit"], "points": [list(p) for p in s["points"]]} for n, s in _series.items()],
        "lines": [list(l) for l in _lines],
        "points": [list(p) for p in _points],
        "titles": dict(_titles),
    }
