import { forwardRef, useImperativeHandle, useRef, useState } from 'react';
import { PanResponder, Platform, StyleSheet, Text, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';

import { signaturePath } from '../lib/forms';
import { colors } from '../theme';

const HEIGHT = 180;

// The server only accepts a PNG/JPEG data URL. react-native-svg exports one on
// phones; the browser preview draws the same strokes on a canvas instead.
const SignaturePad = forwardRef(function SignaturePad({ onDrawing }, ref) {
    const [strokes, setStrokes] = useState([]);
    const current = useRef(strokes);
    current.current = strokes;
    const size = useRef({ width: 300, height: HEIGHT });
    const svg = useRef(null);
    const callback = useRef(onDrawing);
    callback.current = onDrawing;

    const responder = useRef(PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: event => {
            callback.current?.(true);
            const { locationX, locationY } = event.nativeEvent;
            setStrokes(all => [...all, [[locationX, locationY]]]);
        },
        onPanResponderMove: event => {
            const { locationX, locationY } = event.nativeEvent;
            setStrokes(all => [...all.slice(0, -1), [...all[all.length - 1], [locationX, locationY]]]);
        },
        onPanResponderRelease: () => callback.current?.(false),
        onPanResponderTerminate: () => callback.current?.(false),
    })).current;

    useImperativeHandle(ref, () => ({
        isEmpty: () => current.current.length === 0,
        clear: () => setStrokes([]),
        toDataURL: () => {
            const { width, height } = size.current;
            if (Platform.OS === 'web') {
                const canvas = document.createElement('canvas');
                canvas.width = width;
                canvas.height = height;
                const context = canvas.getContext('2d');
                context.fillStyle = '#fff';
                context.fillRect(0, 0, width, height);
                context.strokeStyle = colors.text;
                context.lineWidth = 2.5;
                context.lineCap = 'round';
                current.current.forEach(stroke => context.stroke(new Path2D(signaturePath(stroke))));
                return Promise.resolve(canvas.toDataURL('image/png'));
            }
            return new Promise(resolve => svg.current.toDataURL(
                base64 => resolve(`data:image/png;base64,${base64.replace(/\s/g, '')}`),
                { width: Math.round(width * 2), height: Math.round(height * 2) },
            ));
        },
    }), []);

    return (
        <View
            style={styles.pad}
            onLayout={event => { size.current = event.nativeEvent.layout; }}
            accessibilityLabel="Ô ký tên"
            {...responder.panHandlers}
        >
            <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                <Svg ref={svg} width="100%" height="100%">
                    <Rect x="0" y="0" width="100%" height="100%" fill="#fff" />
                    {strokes.map((stroke, index) => (
                        <Path key={index} d={signaturePath(stroke)} stroke={colors.text} strokeWidth={2.5} strokeLinecap="round" fill="none" />
                    ))}
                </Svg>
            </View>
            {strokes.length === 0 ? <Text style={styles.hint} pointerEvents="none">Ký tên tại đây</Text> : null}
        </View>
    );
});

export default SignaturePad;

const styles = StyleSheet.create({
    pad: {
        height: HEIGHT, borderWidth: 1, borderColor: colors.border, borderRadius: 12, overflow: 'hidden',
        backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center',
    },
    hint: { color: colors.muted },
});
