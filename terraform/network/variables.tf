variable "project_name" {
  type    = string
  default = "listly"
}

variable "aws_region" {
  type    = string
  default = "eu-central-1"
}

variable "vpc_cidr" {
  type    = string
  default = "10.1.0.0/16"
}
