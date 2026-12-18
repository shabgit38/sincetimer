import { readingTypes, type ReadingType } from "@/lib/readingItems";

type ReadingTypeFieldProps = {
  id: string;
  value: ReadingType;
  onChange: (value: ReadingType) => void;
  labelClassName: string;
  selectClassName: string;
};

export default function ReadingTypeField({
  id,
  value,
  onChange,
  labelClassName,
  selectClassName,
}: ReadingTypeFieldProps) {
  return (
    <label className={labelClassName} htmlFor={id}>
      Type *
      <select
        id={id}
        className={selectClassName}
        value={value}
        onChange={(event) => onChange(event.target.value as ReadingType)}
        required
      >
        {readingTypes.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}
