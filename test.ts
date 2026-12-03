// Safe stationary smoke test. Lift wheels and provide a physical power cutoff.
motor.motorStopAll()
serial.writeLine("FAULT=" + motor.hasFault())
