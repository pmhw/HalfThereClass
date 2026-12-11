import time
import ctypes
from ctypes import wintypes, Structure, Union, sizeof

user32 = ctypes.windll.user32
kernel32 = ctypes.windll.kernel32

WNDENUMPROC = ctypes.WINFUNCTYPE(ctypes.c_bool, wintypes.HWND, wintypes.LPARAM)
found = []


@WNDENUMPROC
def enum_cb(hwnd, _lparam):
    if not user32.IsWindowVisible(hwnd):
        return True
    n = user32.GetWindowTextLengthW(hwnd)
    if n <= 0:
        return True
    buf = ctypes.create_unicode_buffer(n + 1)
    user32.GetWindowTextW(hwnd, buf, n + 1)
    title = buf.value
    if '开发者工具' in title or 'DevTools' in title or 'NOVIS' in title or '诺维思' in title:
        found.append((hwnd, title))
    return True


user32.EnumWindows(enum_cb, 0)
if not found:
    raise SystemExit('devtools window not found')
hwnd, title = found[0]
print('window', hwnd, title)

fg = user32.GetForegroundWindow()
pid = wintypes.DWORD()
tid_fg = user32.GetWindowThreadProcessId(fg, ctypes.byref(pid))
pid2 = wintypes.DWORD()
tid_tg = user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid2))
cur = kernel32.GetCurrentThreadId()
user32.AttachThreadInput(cur, tid_fg, True)
user32.AttachThreadInput(cur, tid_tg, True)
user32.ShowWindow(hwnd, 9)
user32.BringWindowToTop(hwnd)
user32.SetForegroundWindow(hwnd)
user32.AttachThreadInput(cur, tid_fg, False)
user32.AttachThreadInput(cur, tid_tg, False)
time.sleep(0.4)
print('focused', user32.GetForegroundWindow() == hwnd)

ULONG_PTR = ctypes.c_size_t


class MOUSEINPUT(Structure):
    _fields_ = [
        ('dx', wintypes.LONG),
        ('dy', wintypes.LONG),
        ('mouseData', wintypes.DWORD),
        ('dwFlags', wintypes.DWORD),
        ('time', wintypes.DWORD),
        ('dwExtraInfo', ULONG_PTR),
    ]


class KEYBDINPUT(Structure):
    _fields_ = [
        ('wVk', wintypes.WORD),
        ('wScan', wintypes.WORD),
        ('dwFlags', wintypes.DWORD),
        ('time', wintypes.DWORD),
        ('dwExtraInfo', ULONG_PTR),
    ]


class HARDWAREINPUT(Structure):
    _fields_ = [
        ('uMsg', wintypes.DWORD),
        ('wParamL', wintypes.WORD),
        ('wParamH', wintypes.WORD),
    ]


class INPUT_I(Union):
    _fields_ = [('mi', MOUSEINPUT), ('ki', KEYBDINPUT), ('hi', HARDWAREINPUT)]


class INPUT(Structure):
    _fields_ = [('type', wintypes.DWORD), ('ii', INPUT_I)]


INPUT_KEYBOARD = 1
KEYEVENTF_KEYUP = 0x0002
VK_CONTROL, VK_SHIFT, VK_P = 0x11, 0x10, 0x50


def key(vk, up=False):
    item = INPUT()
    item.type = INPUT_KEYBOARD
    item.ii.ki = KEYBDINPUT(
        wVk=vk,
        wScan=0,
        dwFlags=KEYEVENTF_KEYUP if up else 0,
        time=0,
        dwExtraInfo=0,
    )
    return item


arr = (INPUT * 6)(
    key(VK_CONTROL),
    key(VK_SHIFT),
    key(VK_P),
    key(VK_P, True),
    key(VK_SHIFT, True),
    key(VK_CONTROL, True),
)
sent = user32.SendInput(6, ctypes.byref(arr), sizeof(INPUT))
print('SendInput', sent, 'sizeof', sizeof(INPUT), 'err', kernel32.GetLastError())
