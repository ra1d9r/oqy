import { StatusBar } from 'expo-status-bar';
import { StyleSheet, Text, View } from 'react-native';

// Skeleton only: screens come in a later step.
export default function App() {
  return (
    <View style={styles.container}>
      <Text>Orleu: заготовка приложения</Text>
      <StatusBar style="auto" />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
