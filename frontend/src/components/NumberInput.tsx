import type { NumberField } from '../types';
import { TextField, TextFieldInput } from '../seed-design/ui/text-field';

interface Props {
  id: string;
  field: NumberField;
  value: string;
  onChange: (v: string) => void;
}

/** 보유 연수, 재해자 수처럼 판정 결과와 함께 보여 줄 숫자 입력칸 */
export function NumberInput({ id, field, value, onChange }: Props) {
  return (
    <TextField
      label={field.label}
      suffix={field.unit}
      value={value}
      onValueChange={({ value: next }) => onChange(next.replace(/[^\d.]/g, ''))}
    >
      <TextFieldInput id={id} inputMode="decimal" placeholder="선택" />
    </TextField>
  );
}
