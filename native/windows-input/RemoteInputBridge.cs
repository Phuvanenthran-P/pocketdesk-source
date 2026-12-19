using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Windows.Automation;

internal static class NativeMethods {
  [DllImport("user32.dll", SetLastError=true)] internal static extern uint SendInput(uint nInputs, INPUT[] pInputs, int cbSize);
  [DllImport("user32.dll")] internal static extern bool GetCursorPos(out POINT point);
  [StructLayout(LayoutKind.Sequential)] internal struct POINT { public int x, y; }
  [StructLayout(LayoutKind.Sequential)] internal struct INPUT { public uint type; public InputUnion data; }
  [StructLayout(LayoutKind.Explicit)] internal struct InputUnion { [FieldOffset(0)] public MOUSEINPUT mouse; [FieldOffset(0)] public KEYBDINPUT keyboard; }
  [StructLayout(LayoutKind.Sequential)] internal struct MOUSEINPUT { public int dx,dy; public uint mouseData,dwFlags,time; public IntPtr dwExtraInfo; }
  [StructLayout(LayoutKind.Sequential)] internal struct KEYBDINPUT { public ushort wVk,wScan; public uint dwFlags,time; public IntPtr dwExtraInfo; }
}
internal sealed class Command { public string? action { get; set; } public string? token { get; set; } public string? button { get; set; } public string? key { get; set; } public string? text { get; set; } public int delta { get; set; } public double x { get; set; } public double y { get; set; } }
internal static class Program {
  static bool authorized=false;
  static void Main(){ string? line; while((line=Console.ReadLine())!=null){ try { var c=JsonSerializer.Deserialize<Command>(line); if(c==null)continue; if(c.action=="authorize"){if(string.IsNullOrWhiteSpace(c.token)||c.token.Length<16)throw new UnauthorizedAccessException();authorized=true;continue;} if(!authorized) throw new UnauthorizedAccessException(); Execute(c); bool focused=c.action=="pointer.up" && c.button=="left" && IsTextFieldUnderCursor(); Console.WriteLine(JsonSerializer.Serialize(new {ok=true,textFieldFocused=focused})); } catch(Exception e){ Console.WriteLine(JsonSerializer.Serialize(new {ok=false,error=e.Message})); } } Release(); }
  static bool IsTextFieldUnderCursor(){
    try {
      if(!NativeMethods.GetCursorPos(out var point)) return false;
      var element=AutomationElement.FromPoint(new System.Windows.Point(point.x,point.y));
      for(var depth=0;element!=null && depth<6;depth++,element=TreeWalker.ControlViewWalker.GetParent(element)) {
        if(!element.Current.IsKeyboardFocusable || !element.Current.IsEnabled) continue;
        if(element.Current.ControlType==ControlType.Edit) return true;
        if(element.TryGetCurrentPattern(ValuePattern.Pattern,out var valuePattern) && !((ValuePattern)valuePattern).Current.IsReadOnly) return true;
      }
      return false;
    } catch { return false; }
  }
  static void Execute(Command c){ if(c.action=="release-all"){Release();return;} if(c.action=="probe"){Mouse(0,0,1);return;} if(c.action=="pointer.move") Mouse((int)Math.Clamp(c.x*65535,0,65535),(int)Math.Clamp(c.y*65535,0,65535),1|0x8000); else if(c.action=="pointer.down"||c.action=="pointer.up") Mouse(0,0,c.button=="right"?(c.action.EndsWith("down")?8u:16u):(c.action.EndsWith("down")?2u:4u)); else if(c.action=="mouse.wheel") Mouse(0,0,2048,(uint)c.delta); else if(c.action=="key.down"||c.action=="key.up") Key(c.key!,c.action.EndsWith("up")); else if(c.action=="text.type") TypeText(c.text!); }
  static void Mouse(int x,int y,uint flags,uint data=0){var i=new NativeMethods.INPUT{type=0,data=new NativeMethods.InputUnion{mouse=new NativeMethods.MOUSEINPUT{dx=x,dy=y,mouseData=data,dwFlags=flags}}};if(NativeMethods.SendInput(1,new[]{i},Marshal.SizeOf<NativeMethods.INPUT>())!=1)ThrowInputError();}
  static void ThrowInputError(){var code=Marshal.GetLastWin32Error();throw new InvalidOperationException(code==0?"Windows rejected remote input. Run PocketDesk and the target application at the same privilege level.":$"Windows rejected remote input (Win32 error {code}): {new Win32Exception(code).Message}");}
  static void Key(string key,bool up){ushort vk=(ushort)(key.Length==1?char.ToUpperInvariant(key[0]):key switch{"Enter"=>0x0D,"Escape"=>0x1B,"Tab"=>0x09,"Backspace"=>0x08,"Delete"=>0x2E,"Home"=>0x24,"End"=>0x23,"PageUp"=>0x21,"PageDown"=>0x22,"ArrowUp"=>0x26,"ArrowDown"=>0x28,"ArrowLeft"=>0x25,"ArrowRight"=>0x27,"Control"=>0x11,"Alt"=>0x12,"Shift"=>0x10,"Meta"=>0x5B,_=>0});if(vk==0)throw new ArgumentException("unsupported key");var i=new NativeMethods.INPUT{type=1,data=new NativeMethods.InputUnion{keyboard=new NativeMethods.KEYBDINPUT{wVk=vk,dwFlags=up?2u:0u}}};if(NativeMethods.SendInput(1,new[]{i},Marshal.SizeOf<NativeMethods.INPUT>())!=1)ThrowInputError();}
  static void TypeText(string text){if(string.IsNullOrEmpty(text)||text.Length>1000)throw new ArgumentException("text length is invalid");foreach(char character in text){if(character=='\r')continue;if(character=='\n'){Key("Enter",false);Key("Enter",true);continue;}var inputs=new[]{UnicodeInput(character,0x0004),UnicodeInput(character,0x0004|0x0002)};if(NativeMethods.SendInput((uint)inputs.Length,inputs,Marshal.SizeOf<NativeMethods.INPUT>())!=(uint)inputs.Length)throw new InvalidOperationException("Windows rejected Unicode text input");}}
  static NativeMethods.INPUT UnicodeInput(char character,uint flags)=>new(){type=1,data=new NativeMethods.InputUnion{keyboard=new NativeMethods.KEYBDINPUT{wVk=0,wScan=character,dwFlags=flags}}};
  static void Release(){
    var inputs = new[] {
      KeyInput(0x11, true), KeyInput(0x12, true), KeyInput(0x10, true),
      MouseInput(0, 0, 4), MouseInput(0, 0, 16)
    };
    NativeMethods.SendInput((uint)inputs.Length, inputs, Marshal.SizeOf<NativeMethods.INPUT>());
  }
  static NativeMethods.INPUT KeyInput(ushort key,bool up)=>new(){type=1,data=new NativeMethods.InputUnion{keyboard=new NativeMethods.KEYBDINPUT{wVk=key,dwFlags=up?2u:0u}}};
  static NativeMethods.INPUT MouseInput(int x,int y,uint flags)=>new(){type=0,data=new NativeMethods.InputUnion{mouse=new NativeMethods.MOUSEINPUT{dx=x,dy=y,dwFlags=flags}}};
}
internal static class NativeMethodsExtensions { }

