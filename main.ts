// Based on DFRobot/pxt-motor, copyright DFRobot (2016), GNU LGPL.
// Original author: 1035868977@qq.com. Slow Decay fork: tyjcode.
//% weight=10 color=#DF6721 icon="\uf013" block="DF-Driver S"
namespace motor {
    const PCA9685_ADDRESS = 0x40
    const MODE1 = 0x00
    const MODE2 = 0x01
    const PRESCALE = 0xFE
    const LED0_ON_L = 0x06
    const PWM_FREQ = 800
    const REFRESH_MS = 100

    export enum Motors {
        M1 = 0x1,
        M2 = 0x2,
        M3 = 0x3,
        M4 = 0x4,
        INI = 0x0
    }

    export enum Dir {
        //% blockId="CW" block="CW"
        CW = 1,
        //% blockId="CCW" block="CCW"
        CCW = -1,
        //% blockId="NONE" block="NONE"
        NONE = 0
    }

    let initialized = false
    let fault = false
    let registerBuf = pins.createBuffer(2)
    let motorBuf = pins.createBuffer(9)
    let pairBuf = pins.createBuffer(17)
    let allBuf = pins.createBuffer(33)
    let lastSpeed = [0, 0, 0, 0, 0]
    let lastWrite = [0, 0, 0, 0, 0]
    let valid = [false, false, false, false, false]

    // 1レジスタ書き込み
    function writeRegister(reg: number, value: number): boolean {
        registerBuf[0] = reg
        registerBuf[1] = value
        return pins.i2cWriteBuffer(PCA9685_ADDRESS, registerBuf, false) == 0
    }

    // 駆動命令キャッシュを無効化
    function invalidateCache(): void {
        for (let i = 1; i <= 4; i++) {
            valid[i] = false
        }
    }

    // PWMレジスタ4バイトを設定
    function encodePwm(buf: Buffer, offset: number, on: number, off: number): void {
        buf[offset] = on & 0xFF
        buf[offset + 1] = (on >> 8) & 0x1F
        buf[offset + 2] = off & 0xFF
        buf[offset + 3] = (off >> 8) & 0x1F
    }

    // 符号付き速度に変換（既存の方向指定を維持）
    function signedSpeed(direction: Dir, speed: number): number {
        if (speed != speed) {
            return 0
        }
        if (speed > 255) {
            speed = 255
        } else if (speed < -255) {
            speed = -255
        }
        if (direction == Dir.NONE) {
            return speed
        }
        if (speed < 0) {
            return 0
        }
        if (direction == Dir.CW) {
            return speed
        }
        if (direction == Dir.CCW) {
            return -speed
        }
        return 0
    }

    // pn、ppの順に8バイトを設定（Slow Decay）
    function encodeMotor(buf: Buffer, offset: number, speed: number): void {
        let pwm = Math.round(Math.abs(speed) * 4095 / 255)
        let holdPwm = 4096 - pwm
        if (pwm == 0) {
            encodePwm(buf, offset, 0, 4096)
            encodePwm(buf, offset + 4, 0, 4096)
        } else if (speed > 0) {
            encodePwm(buf, offset, 0, holdPwm)
            encodePwm(buf, offset + 4, 4096, 0)
        } else {
            encodePwm(buf, offset, 4096, 0)
            encodePwm(buf, offset + 4, 0, holdPwm)
        }
    }

    // M4～M1の8出力をFULL OFFにする
    function writeAllOff(): boolean {
        allBuf[0] = LED0_ON_L
        for (let i = 0; i < 4; i++) {
            encodeMotor(allBuf, 1 + i * 8, 0)
        }
        return pins.i2cWriteBuffer(PCA9685_ADDRESS, allBuf, false) == 0
    }

    // 通信異常時の停止試行（停止を保証するものではない）
    function tryFaultStop(): void {
        // SLEEPとAIを設定し、停止データを送る。故障中は起動しない
        if (writeRegister(MODE1, 0x31)) {
            writeAllOff()
        }
    }

    // 異常を保持し、以後の駆動を禁止する
    function fail(): void {
        fault = true
        initialized = false
        invalidateCache()
        tryFaultStop()
    }

    // PCA9685初期化（800Hz指定、AI有効、STOP時に出力更新）
    function initPCA9685(): boolean {
        invalidateCache()
        initialized = false
        // SLEEP中に停止データを設定し、起動前に周波数を変更
        if (!writeRegister(MODE1, 0x31) || !writeAllOff()) {
            fail()
            return false
        }
        let prescale = Math.floor(25000000 / 4096 / PWM_FREQ - 1 + 0.5)
        if (!writeRegister(MODE2, 0x04) ||
            !writeRegister(PRESCALE, prescale) ||
            !writeRegister(MODE1, 0x21)) {
            fail()
            return false
        }
        control.waitMicros(5000)
        if (!writeRegister(MODE1, 0xA1) || !writeAllOff()) {
            fail()
            return false
        }
        initialized = true
        return true
    }

    // 初期化と異常状態の確認
    function ready(): boolean {
        if (fault) {
            return false
        }
        if (!initialized) {
            return initPCA9685()
        }
        return true
    }

    // 同じ非停止命令は最大100msだけ省略
    function canSkip(index: number, speed: number): boolean {
        let elapsed = input.runningTime() - lastWrite[index]
        return speed != 0 && valid[index] && lastSpeed[index] == speed && elapsed >= 0 && elapsed < REFRESH_MS
    }

    // 成功した命令だけを記録
    function remember(index: number, speed: number): void {
        lastSpeed[index] = speed
        lastWrite[index] = input.runningTime()
        valid[index] = true
    }

    // 1モーターを1回のI2C通信で制御
    function writeMotor(index: number, speed: number): boolean {
        motorBuf[0] = LED0_ON_L + (4 - index) * 8
        encodeMotor(motorBuf, 1, speed)
        if (pins.i2cWriteBuffer(PCA9685_ADDRESS, motorBuf, false) != 0) {
            fail()
            return false
        }
        remember(index, speed)
        return true
    }

    // 既存のモーター駆動API
    //% weight=90
    //% blockId=motor_MotorRun block="Motor|%index|dir|%Dir|speed|%speed"
    //% speed.min=0 speed.max=255
    //% index.fieldEditor="gridpicker" index.fieldOptions.columns=2
    //% direction.fieldEditor="gridpicker" direction.fieldOptions.columns=2
    export function MotorRun(index: Motors, direction: Dir, speed: number): void {
        // INIは従来と同じく初期化のみ
        if (index == Motors.INI) {
            ready()
            return
        }
        if (index < 1 || index > 4) {
            return
        }
        let value = signedSpeed(direction, speed)
        if (fault && value == 0) {
            tryFaultStop()
            return
        }
        if (!ready()) {
            return
        }
        if (!canSkip(index, value)) {
            writeMotor(index, value)
        }
    }

    // M1・M2を一括制御（正=CW、負=CCW、0=停止）
    //% weight=100
    //% blockId=motor_run_pair block="Motor M1 %m1 M2 %m2"
    //% m1.min=-255 m1.max=255 m1.defl=60
    //% m2.min=-255 m2.max=255 m2.defl=60
    export function MotorRunPair(m1: number, m2: number): void {
        m1 = signedSpeed(Dir.NONE, m1)
        m2 = signedSpeed(Dir.NONE, m2)
        if (fault && m1 == 0 && m2 == 0) {
            tryFaultStop()
            return
        }
        if (!ready()) {
            return
        }
        let skip1 = canSkip(1, m1)
        let skip2 = canSkip(2, m2)
        if (skip1 && skip2) {
            return
        }
        // 片輪だけの変更は短い9バイト通信
        if (skip1) {
            writeMotor(2, m2)
            return
        }
        if (skip2) {
            writeMotor(1, m1)
            return
        }
        // CH4,5=M2、CH6,7=M1
        pairBuf[0] = LED0_ON_L + 4 * 4
        encodeMotor(pairBuf, 1, m2)
        encodeMotor(pairBuf, 9, m1)
        if (pins.i2cWriteBuffer(PCA9685_ADDRESS, pairBuf, false) != 0) {
            fail()
            return
        }
        remember(1, m1)
        remember(2, m2)
    }

    // 指定モーターを停止（省略しない）
    //% weight=20
    //% blockId=motor_motorStop block="Motor stop|%index"
    //% index.fieldEditor="gridpicker" index.fieldOptions.columns=2
    export function motorStop(index: Motors): void {
        if (index < 1 || index > 4) {
            return
        }
        if (fault) {
            tryFaultStop()
            return
        }
        if (ready()) {
            writeMotor(index, 0)
        }
    }

    // 全4モーターを一括停止（省略しない）
    //% weight=10
    //% blockId=motor_motorStopAll block="Motor Stop All"
    export function motorStopAll(): void {
        if (fault) {
            tryFaultStop()
            return
        }
        if (!ready()) {
            return
        }
        if (!writeAllOff()) {
            fail()
            return
        }
        invalidateCache()
    }

    // 通信異常が発生したかを確認
    //% weight=8
    //% blockId=motor_has_fault block="Motor communication fault"
    export function hasFault(): boolean {
        return fault
    }

    // 明示的な再初期化（全モーター停止状態で復帰）
    //% weight=7
    //% blockId=motor_reset_fault block="Motor reset fault"
    export function resetFault(): void {
        fault = true
        if (initPCA9685()) {
            fault = false
        }
    }
}
