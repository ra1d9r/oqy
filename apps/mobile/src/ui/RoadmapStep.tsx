import { View } from 'react-native';
import type { RoadmapStatus } from '../data/schema';
import { colors } from '../theme';
import { FigmaSvg } from './FigmaSvg';
import { Tappable } from './Tappable';
import { Txt } from './Txt';

const art = { done: 'rmStepDone', current: 'rmStepCurrent', locked: 'rmStepLocked' } as const;
const statusWord: Record<RoadmapStatus, string> = { done: 'пройден', current: 'текущий', locked: 'закрыт' };

type Props = { position: number; title: string; status: RoadmapStatus; onPress: () => void };

/** «Кнопка шага N» (Figma Roadmap): 3D coin, 58.5 × 54; done has a tick, others a number. */
export function RoadmapStep({ position, title, status, onPress }: Props) {
  return (
    <Tappable label={`Шаг ${position}, ${statusWord[status]}: ${title}`} onPress={onPress} style={{ width: 58.52, height: 53.96 }}>
      <FigmaSvg name={art[status]} />
      {status === 'done' ? null : (
        <View style={{ position: 'absolute', left: 0, right: 0, top: 10 }} pointerEvents="none">
          <Txt variant="displayM" align="center" color={status === 'current' ? colors.textPrimary : colors.textSecondary}>
            {position}
          </Txt>
        </View>
      )}
    </Tappable>
  );
}
