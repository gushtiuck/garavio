import Image from "next/image";

export function BrandLogo({
  variant = "lockup",
  className,
  priority = false,
}: {
  variant?: "lockup" | "symbol";
  className?: string;
  priority?: boolean;
}) {
  if (variant === "symbol") {
    return (
      <Image
        src="/brand/symbol.png"
        alt="Garavio Manager"
        width={64}
        height={64}
        className={className}
        priority={priority}
      />
    );
  }

  return (
    <Image
      src="/brand/logo.png"
      alt="Garavio Manager"
      width={240}
      height={140}
      className={className}
      priority={priority}
    />
  );
}
