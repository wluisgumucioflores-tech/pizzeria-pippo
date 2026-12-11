import { Type } from 'class-transformer';
import { IsArray, IsNumber, IsOptional, IsString, IsUUID, ValidateNested } from 'class-validator';
import { BranchPriceInputDto } from './branch-price-input.dto';
import { RecipeInputDto } from './recipe-input.dto';

export class VariantInputDto {
  // Present when the form is editing a variant that already exists: it lets
  // update() rename it in place instead of creating a new row. Absent for
  // variants just added in the form.
  @IsOptional()
  @IsUUID()
  id?: string;

  @IsString()
  name: string;

  @IsNumber()
  base_price: number;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BranchPriceInputDto)
  branch_prices: BranchPriceInputDto[];

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => RecipeInputDto)
  recipes: RecipeInputDto[];
}
