import { readingTypes, type ReadingType } from "@/lib/readingItems";

type ReadingTypeFieldProps = {
  id: string;
  value: ReadingType;
  onChange: (value: ReadingType) => void;
  customTypes?: string[];
  labelClassName: string;
  inputClassName: string;
};

export default function ReadingTypeField({
  id,
  value,
  onChange,
  customTypes = [],
  labelClassName,
  inputClassName,
}: ReadingTypeFieldProps) {
  return (
    <label className={labelClassName} htmlFor={id}>
      Type *
      <input
        id={id}
        className={inputClassName}
        type="text"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        list={`${id}-suggestions`}
        placeholder="Book, Article, Podcast..."
        required
      />
      <datalist id={`${id}-suggestions`}>
        {readingTypes.map((option) => (
          <option key={option.value} value={option.value} label={option.label} />
        ))}
        {customTypes.map((type) => (
          <option key={type} value={type} />
        ))}
      </datalist>
    </label>
  );
}
