import { Platform } from 'react-native';
import { File } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';

export const pickImage = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7 });
    return result.canceled ? null : result.assets[0];
};

// Expo's fetch takes a File object; React Native's old {uri, name, type} shape is rejected.
export const imagePart = asset => (Platform.OS === 'web' ? asset.file : new File(asset.uri));
