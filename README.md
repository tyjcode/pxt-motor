# DF-Driver S

DFRobot Micro:bit Driver Expansion Board / PCA9685 (0x40) / HR8833.
Original: https://github.com/DFRobot/pxt-motor (GNU LGPL, DFRobot, 2016).
Fork: https://github.com/tyjcode/pxt-motor

## v0.1.0 (2026-12-03)

- Slow Decay, PWM target 800 Hz (prescale 7; nominal 762.94 Hz at 25 MHz).
- MotorRun, Motors, Dir, motorStop, motorStopAll and existing block IDs retained.
- MotorRunPair(m1, m2): positive CW, negative CCW, zero stop. M1/M2 combined when both need a write.
- Auto-increment and STOP-update mode; 9-byte motor / 17-byte pair / 33-byte all-stop buffers reused.
- Successful identical nonzero commands are skipped for less than 100 ms; refresh occurs only on a subsequent call, not via a background timer. Zero/stop commands always write. Do not access the PCA9685 directly from another extension while using this library.
- I2C write failures latch hasFault() and prevent further MotorRun/MotorRunPair commands; a best-effort all-motor stop is attempted (SLEEP + auto-increment, then FULL OFF; no wake until explicit reset). No automatic restart. resetFault() explicitly reinitializes and stops all motors; check hasFault() afterward. The application must also stop its own running state and require a deliberate new start.
- Initialization writes FULL OFF for all four motors before waking the oscillator, sets MODE2=0x04 (noninverting, totem pole, update on STOP), preserves the original nominal PWM frequency. motorStop uses explicit FULL OFF rather than ON=OFF=0; the intended output is low/low.
- No servo support; channels 8–15 are not written by bulk motor stop.
- I2C speed is NOT changed by this extension. With tyjcode/pxt-i2c-speed use 250 kHz after bench validation. 400 kHz previously caused loss of control in this robot.

## Upload

Replace only main.ts, pxt.json, README.md and test.ts in the existing repository. Keep the original _locales, image and other repository files.

## Example

```typescript
i2cSpeed.setSpeed(250)
motor.motorStopAll()
// In your line trace loop:
motor.MotorRunPair(60, 60)
// Stop immediately if a communication error is reported.
if (motor.hasFault()) {
    motor.motorStopAll()
    // Set the application running flag to false; require a new manual start.
}
```

## Safety and limitations

A blocked CODAL I2C call cannot be timed out by this TypeScript extension. A failed I2C stop does not prove that motor outputs stopped. A write ACK is not readback verification. An independent physical motor-power cutoff is required; test with wheels raised. No automatic speed fallback or recovery, no hardware watchdog, no autonomous timeout. Do not call resetFault from the running loop. Calls assume the usual cooperative MakeCode execution and centralized motor commands; no parallel-access lock is provided. Read errors in the separate ADS1015 extension are outside this library.

## Prior fork notes

Slow Decay improved low-speed operation. 50 Hz: jerky; 100 Hz: improved stability; 500/800 Hz: stable and smooth; 1000 Hz: more audible PWM noise. These are prior tests, not new v0.1.0 hardware results.

## License

GNU LGPL (original source notice); pxt.json retains original GNU metadata.

## Supported targets

* for PXT/microbit
```package
motor=github:tyjcode/pxt-motor
```
