import { ApiProperty } from "@nestjs/swagger";
import { IsNotEmpty, IsString, MaxLength, MinLength } from "class-validator";
import { Expose, Transform } from "class-transformer";

export class CopyTaskDto {
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MinLength(1)
  @MaxLength(60)
  @ApiProperty({
    description: "The title of the copied task.",
    example: "Copy of My Task",
  })
  @Expose()
  readonly title!: string;
}
